/**
 * What Leaf's bot is asked on Discord's gateway (`INTERACTION_CREATE`): `/leaf`, the message's
 * Play button, or a card's Join button opens Leaf as an Activity where it was asked (answer type 12,
 * which Discord carries out); `/leaf` then puts a card in the channel naming everyone currently in
 * that Activity instance, with Play, so others can come along, and how many are in Leaf and where,
 * updated for 14 minutes. The role's buttons go to `LeafRole`. Anything else is let pass.
 */
import {
  Clock,
  Context,
  Duration,
  Effect,
  FiberSet,
  Layer,
  Option,
  Redacted,
  Ref,
  Schedule,
  Schema,
  Semaphore,
} from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

import { Visits } from "../activity/visits.ts";
import { AppConfig, DISCORD_API } from "../config.ts";
import { CallMembers } from "../sittings/members.ts";
import { BUTTONS, LeafRole } from "./roles.ts";

/** Where Leaf is played on the web, linked from `/leaf` cards and fallback replies. */
export const LEAF_URL = "https://leaf.seqwawa.com";
/** The slash command that opens Leaf (`scripts/leaf-role-message.ts` makes it). */
export const COMMAND = "leaf";
/** What a player is told when Discord will not open Leaf where they asked. */
export const CANNOT_OPEN = `Discord could not open Leaf here. Try /leaf in a voice call, or play at ${LEAF_URL}`;
/** The message's button that opens Leaf. */
export const PLAY_BUTTON = "leaf:play";
/** A `/leaf` card's button, which opens Leaf for whoever presses it, in the card's channel. */
export const JOIN_BUTTON = "leaf:join";

/** The green of the invitation card, from Leaf's icon. */
const CARD_GREEN = 0x3f7a35;
/**
 * How often a card counts again who is in Leaf, and for how long: Discord lets an interaction's
 * messages be edited for 15 minutes, so 28 times, the last at 14 minutes.
 */
const COUNT_EVERY = Duration.seconds(30);
const COUNTS = 28;
/** How long after a card's Play press Leaf asks Discord again who is in the session. */
const JOIN_REFRESH_AFTER = Duration.seconds(2);
/** The most Discord mentions named on one card before summarising the rest. */
const MOST_NAMED = 5;
/** How long a newly launched session keeps its optimistic starter before an empty lookup clears it. */
const STARTUP_GRACE_MS = 45_000;
/** Discord's acknowledgment deadline for an interaction callback, in milliseconds. */
const CALLBACK_MS = 3000;
/** Bound on optional response body reads so a stalled stream never blocks posting or refreshing a card. */
const BODY_WITHIN = Duration.seconds(1);

/** The game's places as a card names them, in its order. */
const PLACE_NAMES: ReadonlyArray<readonly [string, string]> = [
  ["town", "Guild Town"],
  ["works", "Works"],
  ["table", "Little Raid"],
  ["grove", "Grove"],
  ["camp", "Camps"],
  ["country", "The country"],
];

/** Who is in Leaf, as a card says it: how many in all, and how many in each place anybody is in. */
export const inLeaf = (byPlace: Readonly<Record<string, number>>): string => {
  const all = Object.values(byPlace).reduce((sum, n) => sum + n, 0);
  if (all === 0) return "Nobody yet";
  const places = PLACE_NAMES.flatMap(([place, name]) => {
    const n = byPlace[place] ?? 0;
    return n === 0 ? [] : [`${name} ${n}`];
  });
  return `**${all}** online\n${places.join(" · ")}`;
};

/** The invitation card's line naming who is playing in this Discord Activity session, without pinging. */
export const whoPlays = (who: string | readonly string[] | null): string => {
  if (who === null) return "Play Leaf together here. Press Play to join.";
  const players = [...new Set(typeof who === "string" ? [who] : who)];
  if (players.length === 0) return "Nobody is in this session now. Press Play to start.";
  if (players.length === 1) return `<@${players[0]}> is playing Leaf. Press Play to join.`;
  if (players.length <= MOST_NAMED) {
    const head = players
      .slice(0, -1)
      .map((id) => `<@${id}>`)
      .join(", ");
    return `${head} and <@${players[players.length - 1]}> are playing Leaf. Press Play to join.`;
  }
  const shown = players
    .slice(0, MOST_NAMED - 1)
    .map((id) => `<@${id}>`)
    .join(", ");
  const rest = players.length - (MOST_NAMED - 1);
  return `${shown} and ${rest} others are playing Leaf. Press Play to join.`;
};

/**
 * The invitation `/leaf` puts in the channel, in the way of Discord's own: Leaf's icon (`icon`, its
 * address on Discord's CDN, when known), everyone playing in this session (named, never pinged),
 * who is in Leaf and where (`byPlace`), counted at `at`, and Play, which opens Leaf for whoever presses it.
 */
export const playingCard = (
  who: string | readonly string[] | null,
  icon: string | null,
  byPlace: Readonly<Record<string, number>>,
  at: number,
) => ({
  allowed_mentions: { parse: [] },
  embeds: [
    {
      color: CARD_GREEN,
      title: "Game invitation",
      url: LEAF_URL,
      description: whoPlays(who),
      fields: [{ name: "In Leaf now", value: inLeaf(byPlace) }],
      footer: { text: "Counted" },
      timestamp: new Date(at).toISOString(),
      ...(icon === null ? {} : { thumbnail: { url: icon } }),
    },
  ],
  components: [{ type: 1, components: [{ type: 2, style: 3, label: "Play", custom_id: JOIN_BUTTON }] }],
});

/** Edits an invitation card once; a refused edit or timeout is logged and swallowed. */
const patchCard = (client: HttpClient.HttpClient, message: string, body: unknown) =>
  client.execute(HttpClientRequest.patch(message).pipe(HttpClientRequest.bodyJsonUnsafe(body))).pipe(
    Effect.timeout(Duration.seconds(10)),
    Effect.flatMap((edited) =>
      edited.status < 300
        ? Effect.void
        : Effect.logInfo("discord_card_edit_refused").pipe(Effect.annotateLogs({ status: edited.status })),
    ),
    Effect.ignore,
  );

/**
 * A card's counts again (`edit`) put on its message every 30 seconds from its post, 28 times: a
 * fixed beat, so that slow edits never push the last past Discord's 15 minutes.
 */
const recounts = (edit: Effect.Effect<void>) =>
  Effect.delay(Effect.repeat(edit, { schedule: Schedule.fixed(COUNT_EVERY), times: COUNTS - 1 }), COUNT_EVERY);

/** Leaf's application, of what the card reads: its id and icon. */
const App = Schema.Struct({ id: Schema.String, icon: Schema.NullOr(Schema.String) });
/** A message Discord posted, of what Leaf reads: its id, to edit it. */
const Posted = Schema.Struct({ id: Schema.String });
/** Discord's response to a `type: 12` callback when `with_response=true`: the Activity instance id. */
const Launched = Schema.Struct({
  interaction: Schema.optional(Schema.Struct({ activity_instance_id: Schema.optional(Schema.NullOr(Schema.String)) })),
  resource: Schema.optional(
    Schema.Struct({ activity_instance: Schema.optional(Schema.NullOr(Schema.Struct({ id: Schema.String }))) }),
  ),
});

/** An interaction, of what Leaf reads to route it: its kind and its command's name or button's id. */
const Asked = Schema.Struct({
  id: Schema.String,
  application_id: Schema.optional(Schema.String),
  token: Schema.String,
  type: Schema.Number,
  /** Who asked: `member.user` in a server, `user` elsewhere. */
  member: Schema.optional(Schema.Struct({ user: Schema.Struct({ id: Schema.String }) })),
  user: Schema.optional(Schema.Struct({ id: Schema.String })),
  /** The card message a button was pressed on, when present. */
  message: Schema.optional(Schema.Struct({ id: Schema.String })),
  /** Where it was asked: 0 a server, 1 the bot's DM, 2 another DM or group. */
  context: Schema.optional(Schema.Number),
  /** Which installs let it through: "0" the server's, "1" the player's own. */
  authorizing_integration_owners: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  data: Schema.optional(
    Schema.Struct({ name: Schema.optional(Schema.String), custom_id: Schema.optional(Schema.String) }),
  ),
});
const readAsked = Schema.decodeUnknownOption(Asked);

/** What Discord told Leaf about who is currently in a session: live ids, or unavailable on error/limit. */
type SessionUsers = readonly string[] | null;

/** Orders live participants stably: keeps `starter` first while they are still in the session. */
const orderPlayers = (starter: string, users: readonly string[]): readonly string[] => {
  const unique = [...new Set(users)];
  return unique.includes(starter) ? [starter, ...unique.filter((id) => id !== starter)] : unique;
};

/** Live state kept for an active `/leaf` card while its 14-minute edit window is open. */
interface ActiveCard {
  readonly onJoin: (joiner: string | undefined, nextInstance: string | null, seq: number) => Effect.Effect<void>;
}

/** Reads the launched Activity's instance id from a `type: 12` callback response (`with_response=true`). */
const launchedInstance = (response: HttpClientResponse.HttpClientResponse) =>
  response.status === 204
    ? Effect.succeed<string | null>(null)
    : HttpClientResponse.schemaBodyJson(Launched)(response).pipe(
        Effect.map((body) => body.resource?.activity_instance?.id ?? body.interaction?.activity_instance_id ?? null),
        Effect.timeout(BODY_WITHIN),
        Effect.orElseSucceed(() => null),
      );

/** Immutable snapshot of one `/leaf` card's tracked session across its 14-minute refresh window. */
interface CardState {
  readonly instance: string | null;
  readonly starter: string;
  readonly sawLive: boolean;
  readonly ended: boolean;
  readonly startedAt: number;
  readonly players: readonly string[] | null;
  readonly generation: number;
  readonly lastJoinSeq: number;
}

/** Computes the next card roster from Discord's live session users, honouring a bounded startup grace. */
const advanceCard = (state: CardState, live: SessionUsers, now: number, initial: boolean): CardState => {
  if (state.instance === null) {
    return !initial && now - state.startedAt >= STARTUP_GRACE_MS ? { ...state, players: null } : state;
  }
  if (live === null) return state;
  if (initial) {
    const merged = [state.starter, ...new Set(live.filter((id) => id !== state.starter))];
    return { ...state, sawLive: state.sawLive || live.length > 0, players: merged };
  }
  if (live.length > 0) return { ...state, sawLive: true, ended: false, players: orderPlayers(state.starter, live) };
  if (state.sawLive || now - state.startedAt >= STARTUP_GRACE_MS) return { ...state, ended: true, players: [] };
  return state;
};

/** Applies a Play callback's instance update in interaction arrival order, ignoring older callbacks. */
const switchSession = (
  cur: CardState,
  joiner: string | undefined,
  nextInstance: string | null,
  at: number,
  seq: number,
): CardState => {
  if (seq < cur.lastJoinSeq) return cur;
  if (nextInstance !== null && (cur.instance !== nextInstance || cur.ended)) {
    return {
      instance: nextInstance,
      starter: joiner ?? cur.starter,
      sawLive: false,
      ended: false,
      startedAt: at,
      players: joiner === undefined ? [] : [joiner],
      generation: cur.generation + 1,
      lastJoinSeq: seq,
    };
  }
  if (nextInstance === null) return { ...cur, lastJoinSeq: seq };
  return { ...cur, ended: false, lastJoinSeq: seq, generation: cur.generation + 1 };
};

interface CardDeps {
  readonly client: HttpClient.HttpClient;
  readonly visits: Visits["Service"];
  readonly members: CallMembers["Service"];
  readonly counting: FiberSet.FiberSet;
  readonly icon: Effect.Effect<string | null>;
  readonly canAskUsers: boolean;
  readonly activeCards: Map<string, ActiveCard>;
  readonly joinSeq: Ref.Ref<number>;
}

/** Posts the initial follow-up card message to Discord and returns its message id, or `null` if refused. */
const postFollowUp = (client: HttpClient.HttpClient, webhook: string, card: unknown) =>
  client.execute(HttpClientRequest.post(webhook).pipe(HttpClientRequest.bodyJsonUnsafe(card))).pipe(
    Effect.flatMap((posted) =>
      posted.status >= 300
        ? Effect.logInfo("discord_card_refused").pipe(
            Effect.annotateLogs({ status: posted.status }),
            Effect.as<string | null>(null),
          )
        : HttpClientResponse.schemaBodyJson(Posted)(posted).pipe(Effect.map((body) => body.id)),
    ),
    Effect.timeout(Duration.seconds(10)),
  );

/** Posts a `/leaf` invitation card and keeps its player list and live counts updated for 14 minutes. */
const postCard = (
  deps: CardDeps,
  asked: typeof Asked.Type,
  who: string,
  appId: string,
  initialInstance: string | null,
) =>
  Effect.gen(function* () {
    const startedAt = yield* Clock.currentTimeMillis;
    const stateRef = yield* Ref.make<CardState>({
      instance: initialInstance,
      starter: who,
      sawLive: false,
      ended: false,
      startedAt,
      players: [who],
      generation: 0,
      lastJoinSeq: 0,
    });
    const refreshQueued = yield* Ref.make(false);
    const oneEdit = yield* Semaphore.make(1);

    const initialLive = initialInstance === null ? null : yield* deps.members.users(initialInstance);
    const postedAt = yield* Clock.currentTimeMillis;
    const initialState = yield* Ref.modify(stateRef, (cur) => {
      const updated = advanceCard(cur, initialLive, postedAt, true);
      return [updated, updated] as const;
    });
    const initialCard = playingCard(
      initialState.players,
      yield* deps.icon,
      yield* deps.visits.byPlace(postedAt),
      postedAt,
    );

    // A follow-up on the interaction: Discord posts it in the channel as the app.
    const webhook = `${DISCORD_API}/webhooks/${appId}/${asked.token}`;
    const id = yield* postFollowUp(deps.client, webhook, initialCard);
    if (id === null) return;

    const messageUrl = `${webhook}/messages/${id}`;
    // Serialize every refresh and PATCH for this card, discarding results from superseded instances.
    const edit = oneEdit.withPermits(1)(
      Effect.gen(function* () {
        const before = yield* Ref.get(stateRef);
        const live = before.instance === null || before.ended ? null : yield* deps.members.users(before.instance);
        const now = yield* Clock.currentTimeMillis;
        const next = yield* Ref.modify(stateRef, (cur) => {
          if (cur.generation !== before.generation) return [null, cur] as const;
          const updated = advanceCard(cur, live, now, false);
          return [updated, updated] as const;
        });
        if (next === null) return;
        const card = playingCard(next.players, yield* deps.icon, yield* deps.visits.byPlace(now), now);
        if ((yield* Ref.get(stateRef)).generation !== before.generation) return;
        yield* patchCard(deps.client, messageUrl, card);
      }),
    );

    const onJoin = (joiner: string | undefined, nextInstance: string | null, seq: number) =>
      Effect.gen(function* () {
        const joinedAt = yield* Clock.currentTimeMillis;
        yield* Ref.update(stateRef, (cur) => switchSession(cur, joiner, nextInstance, joinedAt, seq));
        const shouldQueue = yield* Ref.modify(refreshQueued, (queued) => [!queued, true]);
        if (!shouldQueue) return;
        yield* FiberSet.run(
          deps.counting,
          Effect.sleep(JOIN_REFRESH_AFTER).pipe(Effect.ensuring(Ref.set(refreshQueued, false)), Effect.andThen(edit)),
        );
      });

    deps.activeCards.set(id, { onJoin });
    // Counted again while Discord lets the card be edited; removed once the window closes.
    yield* FiberSet.run(
      deps.counting,
      recounts(edit).pipe(Effect.ensuring(Effect.sync(() => void deps.activeCards.delete(id)))),
    );
  });

const sendCallback = (client: HttpClient.HttpClient, asked: typeof Asked.Type, body: unknown, withResponse = false) =>
  client.execute(
    HttpClientRequest.post(
      `${DISCORD_API}/interactions/${asked.id}/${asked.token}/callback${withResponse ? "?with_response=true" : ""}`,
    ).pipe(HttpClientRequest.bodyJsonUnsafe(body)),
  );

/**
 * Acknowledges an Activity launch (`type: 12`) within the shared `deadline`. If Discord rejects
 * `?with_response=true` with `400`, falls back to plain `type: 12` within the remaining deadline;
 * `429`, other statuses, transport errors, and timeouts are not retried.
 */
const acknowledgeLaunch = (
  client: HttpClient.HttpClient,
  asked: typeof Asked.Type,
  wantInstance: boolean,
  deadline: number,
) =>
  Effect.gen(function* () {
    const first = yield* sendCallback(client, asked, { type: 12 }, wantInstance).pipe(
      Effect.timeout(Duration.millis(CALLBACK_MS)),
    );
    if (!wantInstance || first.status !== 400) return first;
    const left = deadline - (yield* Clock.currentTimeMillis);
    if (left <= 0) return first;
    return yield* sendCallback(client, asked, { type: 12 }, false).pipe(Effect.timeout(Duration.millis(left)));
  });

/** Sends the ephemeral fallback message within the shared `deadline` when launch was refused (not on 429). */
const replyCannotOpen = (client: HttpClient.HttpClient, asked: typeof Asked.Type, status: number, deadline: number) =>
  Effect.gen(function* () {
    if (status === 429) return;
    const left = deadline - (yield* Clock.currentTimeMillis);
    if (left <= 0) return;
    yield* sendCallback(client, asked, {
      type: 4,
      data: { content: CANNOT_OPEN, flags: 64, allowed_mentions: { parse: [] } },
    }).pipe(Effect.timeout(Duration.millis(left)));
  });

const logLaunch = (asked: typeof Asked.Type, response: HttpClientResponse.HttpClientResponse) =>
  Effect.gen(function* () {
    const refused =
      response.status >= 300
        ? yield* response.text.pipe(
            Effect.timeout(BODY_WITHIN),
            Effect.orElseSucceed(() => ""),
          )
        : "";
    yield* Effect.logInfo("discord_launch").pipe(
      Effect.annotateLogs({
        status: response.status,
        context: asked.context ?? null,
        installs: Object.keys(asked.authorizing_integration_owners ?? {}).join(","),
        refused: refused.slice(0, 200),
      }),
    );
  });

/** Who triggered an interaction, if Discord included their user id. */
const requesterOf = (asked: typeof Asked.Type): string | undefined => asked.member?.user.id ?? asked.user?.id;

/** Whether a launch can track live participants on a new or active `/leaf` card. */
const canTrackSession = (
  deps: CardDeps,
  asked: typeof Asked.Type,
  card: boolean,
  who: string | undefined,
  active: ActiveCard | undefined,
): boolean =>
  deps.canAskUsers && ((card && who !== undefined && asked.application_id !== undefined) || active !== undefined);

/**
 * Answers with Leaf's Activity, opened where it was asked. Should Discord refuse to open it there,
 * the player is told so, for their eyes alone, with Leaf's address.
 */
const launchActivity = (deps: CardDeps, asked: typeof Asked.Type, card: boolean) =>
  Effect.gen(function* () {
    const who = requesterOf(asked);
    const active = !card && asked.message !== undefined ? deps.activeCards.get(asked.message.id) : undefined;
    const seq = active !== undefined ? yield* Ref.updateAndGet(deps.joinSeq, (n) => n + 1) : 0;
    const wantInstance = canTrackSession(deps, asked, card, who, active);
    // Discord waits 3 s in total for the acknowledgment; the card after it has its own time.
    const deadline = (yield* Clock.currentTimeMillis) + CALLBACK_MS;
    const response = yield* acknowledgeLaunch(deps.client, asked, wantInstance, deadline);
    if (response.status >= 300) {
      yield* replyCannotOpen(deps.client, asked, response.status, deadline);
      yield* logLaunch(asked, response);
      return;
    }
    yield* logLaunch(asked, response);
    const instance = wantInstance ? yield* launchedInstance(response) : null;
    if (active !== undefined) {
      yield* active.onJoin(who, instance, seq);
      return;
    }
    if (!card || who === undefined || asked.application_id === undefined) return;
    yield* postCard(deps, asked, who, asked.application_id, instance);
  }).pipe(Effect.catch(() => Effect.logWarning("discord_launch_failed")));

export class Interactions extends Context.Service<
  Interactions,
  { readonly take: (data: unknown) => Effect.Effect<void> }
>()("leaf/Interactions") {
  static readonly layer = Layer.effect(
    Interactions,
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;
      const role = yield* LeafRole;
      const visits = yield* Visits;
      const members = yield* CallMembers;
      // The cards counting who is in Leaf, each for its 15 minutes, ended with Leaf.
      const counting = yield* FiberSet.make();
      const token = (yield* AppConfig).activity?.botToken;
      /** Cards currently in their 14-minute edit window, keyed by their Discord message id. */
      const activeCards = new Map<string, ActiveCard>();
      /** Monotonic arrival sequence for Play presses, so late callback bodies never revert newer sessions. */
      const joinSeq = yield* Ref.make(0);
      // Leaf's icon on Discord's CDN, asked once an hour at most; the card goes without it otherwise.
      const icon = yield* Effect.cachedWithTTL(
        (token === undefined
          ? Effect.succeed<string | null>(null)
          : client
              .execute(
                HttpClientRequest.get(`${DISCORD_API}/applications/@me`).pipe(
                  HttpClientRequest.setHeader("authorization", `Bot ${Redacted.value(token)}`),
                ),
              )
              .pipe(
                Effect.flatMap(HttpClientResponse.schemaBodyJson(App)),
                Effect.map((app) =>
                  app.icon === null ? null : `https://cdn.discordapp.com/app-icons/${app.id}/${app.icon}.png?size=256`,
                ),
                Effect.timeout(Duration.seconds(2)),
              )
        ).pipe(Effect.orElseSucceed(() => null)),
        Duration.hours(1),
      );
      const cardDeps: CardDeps = {
        client,
        visits,
        members,
        counting,
        icon,
        canAskUsers: token !== undefined,
        activeCards,
        joinSeq,
      };

      return Interactions.of({
        take: (data) => {
          const asked = Option.getOrUndefined(readAsked(data));
          if (asked === undefined) return Effect.void;
          const { type, data: what } = asked;
          if (type === 2 && what?.name === COMMAND) return launchActivity(cardDeps, asked, true);
          if (type === 3 && (what?.custom_id === PLAY_BUTTON || what?.custom_id === JOIN_BUTTON))
            return launchActivity(cardDeps, asked, false);
          if (type === 3 && (what?.custom_id === BUTTONS.on || what?.custom_id === BUTTONS.off))
            return role.press(data);
          return Effect.void;
        },
      });
    }),
  );
}

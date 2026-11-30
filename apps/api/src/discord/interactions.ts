/**
 * What Leaf's bot is asked on Discord's gateway (`INTERACTION_CREATE`): `/leaf`, the message's
 * Play button, or a card's Join button opens Leaf as an Activity where it was asked (answer type 12,
 * which Discord carries out); `/leaf` then puts a card in the channel, "<who> is playing Leaf", with
 * Join, so others can come along, and how many are in Leaf and where, counted again for 14 minutes.
 * The role's buttons go to `LeafRole`. Anything else is let pass.
 */
import { Clock, Context, Duration, Effect, FiberSet, Layer, Option, Redacted, Schedule, Schema } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

import { Visits } from "../activity/visits.ts";
import { AppConfig, DISCORD_API } from "../config.ts";
import { BUTTONS, LeafRole } from "./roles.ts";

/** The slash command that opens Leaf (`scripts/leaf-role-message.ts` makes it). */
export const COMMAND = "leaf";
/** What a player is told when Discord will not open Leaf where they asked. */
export const CANNOT_OPEN =
  "Discord could not open Leaf here. Try /leaf in a voice call, or play at https://leaf.seqwawa.com";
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

/** The game's places as a card names them, in its order. */
const PLACE_NAMES: ReadonlyArray<readonly [string, string]> = [
  ["town", "Guild Town"],
  ["works", "Works"],
  ["table", "Little Raid"],
  ["grove", "Grove"],
  ["camp", "Camps"],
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

/**
 * The invitation `/leaf` puts in the channel, in the way of Discord's own: Leaf's icon (`icon`, its
 * address on Discord's CDN, when known), who is playing (named, never pinged), who is in Leaf and
 * where (`byPlace`), counted at `at`, and Play, which opens Leaf for whoever presses it.
 */
export const playingCard = (
  who: string,
  icon: string | null,
  byPlace: Readonly<Record<string, number>>,
  at: number,
) => ({
  allowed_mentions: { parse: [] },
  embeds: [
    {
      color: CARD_GREEN,
      title: "Game invitation",
      description: `<@${who}> is playing Leaf. Press Play to join.`,
      fields: [{ name: "In Leaf now", value: inLeaf(byPlace) }],
      footer: { text: "Counted" },
      timestamp: new Date(at).toISOString(),
      ...(icon === null ? {} : { thumbnail: { url: icon } }),
    },
  ],
  components: [{ type: 1, components: [{ type: 2, style: 3, label: "Play", custom_id: JOIN_BUTTON }] }],
});

/**
 * A card's counts again (`card`, as it reads now) put on its message (`message`, its address) every
 * 30 seconds from its post, 28 times: a fixed beat, so that slow edits never push the last past
 * Discord's 15 minutes. A refused edit is logged, and the next goes as planned.
 */
const recounts = <E, R>(client: HttpClient.HttpClient, message: string, card: Effect.Effect<unknown, E, R>) => {
  const recount = card.pipe(
    Effect.flatMap((body) =>
      client.execute(HttpClientRequest.patch(message).pipe(HttpClientRequest.bodyJsonUnsafe(body))),
    ),
    Effect.timeout(Duration.seconds(10)),
    Effect.flatMap((edited) =>
      edited.status < 300
        ? Effect.void
        : Effect.logInfo("discord_card_edit_refused").pipe(Effect.annotateLogs({ status: edited.status })),
    ),
    Effect.ignore,
  );
  return Effect.delay(
    Effect.repeat(recount, { schedule: Schedule.fixed(COUNT_EVERY), times: COUNTS - 1 }),
    COUNT_EVERY,
  );
};

/** Leaf's application, of what the card reads: its id and icon. */
const App = Schema.Struct({ id: Schema.String, icon: Schema.NullOr(Schema.String) });
/** A message Discord posted, of what Leaf reads: its id, to edit it. */
const Posted = Schema.Struct({ id: Schema.String });

/** An interaction, of what Leaf reads to route it: its kind and its command's name or button's id. */
const Asked = Schema.Struct({
  id: Schema.String,
  application_id: Schema.optional(Schema.String),
  token: Schema.String,
  type: Schema.Number,
  /** Who asked: `member.user` in a server, `user` elsewhere. */
  member: Schema.optional(Schema.Struct({ user: Schema.Struct({ id: Schema.String }) })),
  user: Schema.optional(Schema.Struct({ id: Schema.String })),
  /** Where it was asked: 0 a server, 1 the bot's DM, 2 another DM or group. */
  context: Schema.optional(Schema.Number),
  /** Which installs let it through: "0" the server's, "1" the player's own. */
  authorizing_integration_owners: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  data: Schema.optional(
    Schema.Struct({ name: Schema.optional(Schema.String), custom_id: Schema.optional(Schema.String) }),
  ),
});
const readAsked = Schema.decodeUnknownOption(Asked);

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
      // The cards counting who is in Leaf, each for its 15 minutes, ended with Leaf.
      const counting = yield* FiberSet.make();
      const token = (yield* AppConfig).activity?.botToken;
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

      const callback = (asked: typeof Asked.Type, body: unknown) =>
        client.execute(
          HttpClientRequest.post(`${DISCORD_API}/interactions/${asked.id}/${asked.token}/callback`).pipe(
            HttpClientRequest.bodyJsonUnsafe(body),
          ),
        );

      /**
       * Answers with Leaf's Activity, opened where it was asked. Should Discord refuse to open it
       * there, the player is told so, for their eyes alone, with Leaf's address.
       */
      const launch = (asked: typeof Asked.Type, card: boolean) =>
        Effect.gen(function* () {
          // Discord waits 3 s for the answer; the card after it has its own time.
          const response = yield* callback(asked, { type: 12 }).pipe(Effect.timeout(Duration.seconds(3)));
          const refused = response.status >= 300 ? yield* Effect.orElseSucceed(response.text, () => "") : "";
          yield* Effect.logInfo("discord_launch").pipe(
            Effect.annotateLogs({
              status: response.status,
              context: asked.context ?? null,
              installs: Object.keys(asked.authorizing_integration_owners ?? {}).join(","),
              refused: refused.slice(0, 200),
            }),
          );
          if (response.status >= 300) {
            yield* callback(asked, {
              type: 4,
              data: { content: CANNOT_OPEN, flags: 64, allowed_mentions: { parse: [] } },
            });
            return;
          }
          const who = asked.member?.user.id ?? asked.user?.id;
          if (!card || who === undefined || asked.application_id === undefined) return;
          // A follow-up on the interaction: Discord posts it in the channel as the app.
          const webhook = `${DISCORD_API}/webhooks/${asked.application_id}/${asked.token}`;
          const cardNow = Effect.gen(function* () {
            const now = yield* Clock.currentTimeMillis;
            return playingCard(who, yield* icon, yield* visits.byPlace(now), now);
          });
          const posted = yield* client
            .execute(HttpClientRequest.post(webhook).pipe(HttpClientRequest.bodyJsonUnsafe(yield* cardNow)))
            .pipe(Effect.timeout(Duration.seconds(10)));
          if (posted.status >= 300) {
            yield* Effect.logInfo("discord_card_refused").pipe(Effect.annotateLogs({ status: posted.status }));
            return;
          }
          // Counted again while Discord lets the card be edited.
          const { id } = yield* HttpClientResponse.schemaBodyJson(Posted)(posted);
          yield* FiberSet.run(counting, recounts(client, `${webhook}/messages/${id}`, cardNow));
        }).pipe(Effect.catch(() => Effect.logWarning("discord_launch_failed")));

      return Interactions.of({
        take: (data) => {
          const asked = Option.getOrUndefined(readAsked(data));
          if (asked === undefined) return Effect.void;
          const { type, data: what } = asked;
          if (type === 2 && what?.name === COMMAND) return launch(asked, true);
          if (type === 3 && (what?.custom_id === PLAY_BUTTON || what?.custom_id === JOIN_BUTTON))
            return launch(asked, false);
          if (type === 3 && (what?.custom_id === BUTTONS.on || what?.custom_id === BUTTONS.off))
            return role.press(data);
          return Effect.void;
        },
      });
    }),
  );
}

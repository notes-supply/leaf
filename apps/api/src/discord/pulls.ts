/**
 * Pulls from Discord, in any server or DM where a player has Leaf's app: `/pull` rolls with their Leaf exactly as the
 * Grove does, through the play service (the same rules, ledger and refusals), and answers with a video of the roll
 * (`videos.ts`); `/leaf` tells them, besides opening Leaf, what they have to pull with.
 *
 * A roll is named by its interaction, so whatever asks again for the same interaction never rolls twice. A refusal
 * is told to the player alone, in the Grove's words.
 */
import { type Balances, parsePlayerId, type PlayerId, whole } from "@sequoia-leaf/core";
import { BANNERS, isOpen, type PullsNote, type PullsView, RARITIES, type Rarity } from "@sequoia-leaf/pulls";
import { EVERGREEN, pityLine, poolName, prizeName, refusedLine } from "@sequoia-leaf/pulls/names.ts";
import { readNotes, readView } from "@sequoia-leaf/pulls/wire.ts";
import { GROVE } from "@sequoia-leaf/raid/content/banners.ts";
import { catalogAt } from "@sequoia-leaf/raid/content/catalog.ts";
import { eraAt } from "@sequoia-leaf/raid/content/releases.ts";
import { Clock, Context, Duration, Effect, Exit, Fiber, Layer, Option, Schema } from "effect";
import { SecureRandom } from "effect/crypto";
import { HttpClient, HttpClientRequest } from "effect/http";
import { SqlClient } from "effect/sql";

import { Allowances } from "../allowance.ts";
import { Identities, type Standing } from "../auth/session.ts";
import { DISCORD_API } from "../config.ts";
import { PlayerNames } from "../game/names.ts";
import { GAMES } from "../play/games.ts";
import { Play, type Playing } from "../play/service.ts";
import { discordPlayer } from "../players/link.ts";
import { Logins } from "../players/logins.ts";
import { Tuning } from "../tuning/tuning.ts";
import { DiscordId } from "../wire.ts";
import { PullVideos, type Roll, type Want } from "./videos.ts";

export const PULL = "pull";
/** The custom id of a card's "Pull again": `leaf:pull:<count>:<pool>`. */
export const PULL_AGAIN = "leaf:pull";
const EPHEMERAL = 64;
const COMPONENTS_V2 = 1 << 15;
/** How long a roll may take before the answer is put off: Discord takes the first answer within 3 s. */
const ANSWER_WITHIN = Duration.millis(2200);
const STARS: Readonly<Record<string, number>> = { filler: 1, mid: 2, top: 3 };

// ---------- what is asked ----------

const User = Schema.Struct({
  id: Schema.String,
  username: Schema.optional(Schema.String),
  global_name: Schema.optional(Schema.NullOr(Schema.String)),
});
const Said = Schema.Struct({
  name: Schema.String,
  value: Schema.optional(Schema.Union([Schema.String, Schema.Number, Schema.Boolean])),
  focused: Schema.optional(Schema.Boolean),
});
const Asked = Schema.Struct({
  id: Schema.String,
  application_id: Schema.String,
  token: Schema.String,
  type: Schema.Number,
  member: Schema.optional(Schema.Struct({ user: User })),
  user: Schema.optional(User),
  channel_id: Schema.optional(Schema.String),
  message: Schema.optional(Schema.Struct({ id: Schema.String, flags: Schema.optional(Schema.Number) })),
  data: Schema.optional(
    Schema.Struct({
      name: Schema.optional(Schema.String),
      custom_id: Schema.optional(Schema.String),
      options: Schema.optional(Schema.Array(Said)),
    }),
  ),
});
export type Asked = typeof Asked.Type;
export const readAsked = Schema.decodeUnknownOption(Asked);

/** What a `/pull` or a "Pull again" asks for: how many, from which pool, and seen by the player alone or by all. */
export interface PullAsk {
  readonly n: 1 | 10;
  readonly pool: string;
  readonly alone: boolean;
}

export function pullAskOf(asked: Asked): PullAsk {
  const again = asked.data?.custom_id?.split(":");
  if (again !== undefined && `${again[0]}:${again[1]}` === PULL_AGAIN)
    return {
      n: again[2] === "10" ? 10 : 1,
      pool: again.slice(3).join(":") || GROVE,
      // Pressed on a card only its player saw, the roll is theirs alone too.
      alone: ((asked.message?.flags ?? 0) & EPHEMERAL) !== 0,
    };
  const option = (name: string) => asked.data?.options?.find((o) => o.name === name)?.value;
  const pool = option("banner");
  return {
    n: option("count") === 10 ? 10 : 1,
    pool: typeof pool === "string" && pool !== "" ? pool : GROVE,
    alone: option("private") === true,
  };
}

const userOf = (asked: Asked) => asked.member?.user ?? asked.user;

// ---------- what is said ----------

const tierOf = (rarity: Rarity): string => RARITIES[rarity].tier;
const stars = (rarity: Rarity): string => "★".repeat(STARS[tierOf(rarity)] ?? 1);
const worth = (rarity: Rarity): number => Object.keys(RARITIES).indexOf(rarity);

/** What one roll gave, as it is said under its video: the best first, each with its stars and whether it is new. */
export function rollLines(notes: readonly PullsNote[], names: (prize: string) => string): string[] {
  return notes
    .map((note, k) => ({ note, k }))
    .toSorted((a, b) => worth(b.note.rarity) - worth(a.note.rarity) || a.k - b.k)
    .map(
      ({ note }) =>
        `${stars(note.rarity)} **${names(note.prize)}** · ${note.rarity} · ${note.have > 1 ? `you have ${whole(note.have)}` : "NEW"}`,
    );
}

/** Where a player stands for their next pull: their Leaf, free pulls waiting, and how close a top prize is. */
export function standLine(view: PullsView, pool: string, purse: Balances): string {
  const counters = pool === GROVE ? view.counters.grove : view.counters.banner;
  return `Top prize: ${pityLine(counters)} · Free pulls waiting: ${view.free.waiting} · Leaf: ${whole(purse.leaf)}`;
}

/** A roll's card as Discord shows it: in the colour of its best prize, its video or picture, what came out, and its buttons. */
export function rollCard(roll: {
  readonly who: string;
  readonly ask: PullAsk;
  readonly free: boolean;
  readonly poolName: string;
  readonly lines: readonly string[];
  readonly stand: string;
  readonly best: Rarity;
  readonly file: string | null;
}) {
  const head = `<@${roll.who}> pulled ${roll.free ? "a free pull" : roll.ask.n === 10 ? "10" : "1"} in ${roll.poolName}`;
  return {
    flags: COMPONENTS_V2,
    allowed_mentions: { parse: [] },
    components: [
      {
        type: 17,
        accent_color: Number.parseInt(RARITIES[roll.best].colour.slice(1), 16),
        components: [
          ...(roll.file === null ? [] : [{ type: 12, items: [{ media: { url: `attachment://${roll.file}` } }] }]),
          { type: 10, content: [`### ${head}`, ...roll.lines, `-# ${roll.stand}`].join("\n") },
          {
            type: 1,
            components: [
              { type: 2, style: 1, label: "Pull again", custom_id: `${PULL_AGAIN}:${roll.ask.n}:${roll.ask.pool}` },
              { type: 2, style: 2, label: "Open Leaf", custom_id: "leaf:play" },
            ],
          },
        ],
      },
    ],
    ...(roll.file === null ? {} : { attachments: [{ id: 0, filename: roll.file }] }),
  };
}

/** The pools a player may pull from now, as `/pull`'s banner offers them: Evergreen, then each banner open. */
export function poolChoices(now: number, people: readonly { readonly id: string; readonly name: string }[]) {
  const named = BANNERS.filter((b) => isOpen(b.id, now)).map((b) => ({
    name: `${poolName(b.id, peopleAsBanners(people))} (until ${new Date(b.until).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })})`,
    value: b.id,
  }));
  return [{ name: EVERGREEN, value: GROVE }, ...named];
}

const peopleAsBanners = (people: readonly { readonly id: string; readonly name: string; readonly banner?: string }[]) =>
  BANNERS.map((b) => {
    const said = people.find((p) => p.banner === b.id);
    return {
      id: b.id,
      from: b.from,
      until: b.until,
      headliner: said ? { id: said.id, name: said.name } : null,
      called: [],
    };
  });

/** The commands Leaf's app has, in servers and as a user's own app, in servers, DMs and group DMs alike. */
export const COMMANDS = [
  {
    name: "leaf",
    type: 1,
    description: "Play Leaf here, and see what you have to pull with",
    integration_types: [0, 1],
    contexts: [0, 1, 2],
  },
  {
    name: PULL,
    type: 1,
    description: "Pull with your Leaf, as in the Grove, and see a video of what comes out",
    integration_types: [0, 1],
    contexts: [0, 1, 2],
    options: [
      {
        type: 4,
        name: "count",
        description: "How many pulls",
        choices: [
          { name: "1 pull", value: 1 },
          { name: "10 pulls", value: 10 },
        ],
      },
      { type: 3, name: "banner", description: "Evergreen, or a banner open now", autocomplete: true },
      { type: 5, name: "private", description: "Only you see the answer" },
    ],
  },
] as const;

// ---------- doing it ----------

type Rolled =
  | { readonly refused: string }
  | {
      readonly notes: readonly PullsNote[];
      readonly view: PullsView;
      readonly purse: Balances;
      readonly free: boolean;
      readonly playerId: PlayerId;
    };

const webhook = (asked: Asked) => `${DISCORD_API}/webhooks/${asked.application_id}/${asked.token}`;
const GUEST: Standing = { guildRank: null, admin: false };
const Headliner = Schema.Struct({ banner: Schema.String, playerId: Schema.String });

export class DiscordPulls extends Context.Service<
  DiscordPulls,
  {
    readonly pull: (data: unknown) => Effect.Effect<void>;
    readonly choices: (data: unknown) => Effect.Effect<void>;
    readonly purse: (data: unknown) => Effect.Effect<void>;
  }
>()("leaf/DiscordPulls") {
  static readonly layer = Layer.effect(
    DiscordPulls,
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;
      const play = yield* Play;
      const identities = yield* Identities;
      const logins = yield* Logins;
      const names = yield* PlayerNames;
      const tuning = yield* Tuning;
      const videos = yield* PullVideos;
      const sql = yield* SqlClient.SqlClient;
      const random = yield* SecureRandom.SecureRandom;
      const paced = { rolls: { at: -1, by: new Allowances([], 0) }, videos: { at: -1, by: new Allowances([], 0) } };
      const allowed = (kind: "rolls" | "videos", perMinute: number, key: string, now: number): boolean => {
        const held = paced[kind];
        if (held.at !== perMinute)
          paced[kind] = { at: perMinute, by: new Allowances([{ rate: perMinute / 60, burst: perMinute }], 10_000) };
        return perMinute > 0 && paced[kind].by.take(key, now, [1]);
      };

      const send = (request: HttpClientRequest.HttpClientRequest) =>
        client.execute(request).pipe(
          Effect.timeout(Duration.seconds(30)),
          Effect.flatMap((response) =>
            response.status < 300
              ? Effect.void
              : Effect.logInfo("discord_pull_refused").pipe(
                  Effect.annotateLogs({ status: response.status, url: request.url.replace(/\/[\w-]{40,}/, "/…") }),
                ),
          ),
          Effect.catch(() => Effect.logInfo("discord_pull_unsent")),
        );
      const callback = (asked: Asked, body: unknown) =>
        send(
          HttpClientRequest.post(`${DISCORD_API}/interactions/${asked.id}/${asked.token}/callback`).pipe(
            HttpClientRequest.bodyJsonUnsafe(body),
          ),
        );
      const tellAlone = (asked: Asked, content: string) =>
        send(
          HttpClientRequest.post(webhook(asked)).pipe(
            HttpClientRequest.bodyJsonUnsafe({ content, flags: EPHEMERAL, allowed_mentions: { parse: [] } }),
          ),
        );

      /** The player a Discord account plays as, made a guest if Leaf has never seen them, as signing in on the site would. */
      const playerOf = (discord: DiscordId, name: string) =>
        Effect.gen(function* () {
          yield* identities.discordAccount(discord);
          const now = yield* Clock.currentTimeMillis;
          const player = yield* sql
            .withTransaction(discordPlayer(discord, name, now))
            .pipe(
              Effect.provideService(SecureRandom.SecureRandom, random),
              Effect.provideService(Logins, logins),
              Effect.provideService(SqlClient.SqlClient, sql),
              Effect.orDie,
            );
          const minecraft = (yield* logins.minecraftOf([player])).get(player);
          const { guildRank, admin } = minecraft === undefined ? GUEST : yield* identities.standing(minecraft, discord);
          return { playerId: player, guest: guildRank === null && !admin } satisfies Playing;
        });

      /** Each banner's headliner, named as the boards name players (`GET /v1/game/banners`). */
      const people = Effect.gen(function* () {
        const rows = yield* sql`SELECT banner, player_id AS playerId FROM banner_people`.pipe(
          Effect.flatMap(Schema.decodeUnknownEffect(Schema.Array(Headliner))),
          Effect.orDie,
        );
        const known = rows.flatMap(({ banner, playerId }) => {
          const id = parsePlayerId(playerId);
          return id === undefined ? [] : [{ banner, id }];
        });
        const named = yield* names.of(known.map(({ id }) => id));
        return known.map(({ banner, id }) => ({ banner, id, name: named.get(id) ?? "Someone" }));
      });

      const roll = (asked: Asked, ask: PullAsk, discord: DiscordId, name: string) =>
        Effect.gen(function* () {
          const playing = yield* playerOf(discord, name);
          const opened = yield* play.open(playing, GAMES.pulls);
          const before = opened.status === "open" ? readView(opened.view) : null;
          if (before === null) return { refused: "unreadable" } satisfies Rolled;
          // A single pull takes a free pull first, as long as one is waiting: it costs nothing and they only pile up.
          const free = ask.n === 1 && before.free.waiting > 0;
          const command = {
            id: `discord:${asked.id}`,
            do: "pull",
            pool: ask.pool,
            n: ask.n,
            with: free ? "free" : "leaf",
            era: before.era,
          };
          const batch = yield* play.send(playing, GAMES.pulls, [command]);
          if (batch.status === "slow") return { refused: "slow" } satisfies Rolled;
          if (batch.status !== "done") return { refused: "unreadable" } satisfies Rolled;
          const [result] = batch.results;
          if (result === undefined) return { refused: "unreadable" } satisfies Rolled;
          if ("refused" in result) return { refused: result.refused } satisfies Rolled;
          const notes = readNotes(result.notes);
          const view = readView(batch.view);
          if (notes === null || view === null) return { refused: "unreadable" } satisfies Rolled;
          return { notes, view, purse: batch.purse, free, playerId: playing.playerId } satisfies Rolled;
        });

      const answer = (asked: Asked, ask: PullAsk, who: string, rolled: Exclude<Rolled, { readonly refused: string }>) =>
        Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis;
          const tuned = tuning.discord();
          const where = asked.channel_id ?? `dm:${who}`;
          const want: Want = allowed("videos", tuned.videos_per_minute, where, now) ? "video" : "still";
          const pictured = yield* people;
          const drawn: Roll = { at: now, pool: ask.pool, people: pictured, notes: rolled.notes };
          const made = yield* videos.make(want, drawn, tuned.waiting);
          const banners = peopleAsBanners(pictured);
          const cat = catalogAt(eraAt(now));
          const best = rolled.notes.reduce<Rarity>((b, n) => (worth(n.rarity) > worth(b) ? n.rarity : b), "Leafkin");
          const file = made === null ? null : made.want === "video" ? "pulls.mp4" : "pulls.png";
          const card = rollCard({
            who,
            ask,
            free: rolled.free,
            poolName: poolName(ask.pool, banners),
            lines: rollLines(rolled.notes, (prize) => prizeName(cat, prize, banners)),
            stand: standLine(rolled.view, ask.pool, rolled.purse),
            best,
            file,
          });
          const form = new FormData();
          form.append("payload_json", JSON.stringify(card));
          if (made !== null && file !== null)
            form.append(
              "files[0]",
              new Blob([made.bytes], { type: made.want === "video" ? "video/mp4" : "image/png" }),
              file,
            );
          yield* send(
            HttpClientRequest.patch(`${webhook(asked)}/messages/@original`).pipe(HttpClientRequest.bodyFormData(form)),
          );
          yield* Effect.logInfo("discord_pull").pipe(
            Effect.annotateLogs({
              n: ask.n,
              pool: ask.pool,
              free: rolled.free,
              sent: made?.want ?? "words",
              bytes: made?.bytes.length ?? 0,
            }),
          );
        });

      const pull = (data: unknown) =>
        Effect.gen(function* () {
          const asked = Option.getOrUndefined(readAsked(data));
          const user = asked === undefined ? undefined : userOf(asked);
          const discord = Option.getOrUndefined(Schema.decodeUnknownOption(DiscordId)(user?.id));
          if (asked === undefined || user === undefined || discord === undefined) return;
          const ask = pullAskOf(asked);
          const now = yield* Clock.currentTimeMillis;
          if (!allowed("rolls", tuning.discord().rolls_per_minute, discord, now))
            return yield* callback(asked, { type: 4, data: { content: refusedLine("slow"), flags: EPHEMERAL } });
          const rolling = yield* Effect.forkChild(
            roll(asked, ask, discord, user.global_name ?? user.username ?? "Someone"),
          );
          const early = yield* Fiber.await(rolling).pipe(Effect.timeoutOption(ANSWER_WITHIN));
          if (Option.isSome(early) && Exit.isSuccess(early.value) && "refused" in early.value.value)
            return yield* callback(asked, {
              type: 4,
              data: { content: refusedLine(early.value.value.refused), flags: EPHEMERAL },
            });
          // Put off: the video follows. Whether all see it is said now, and cannot change after.
          yield* callback(asked, { type: 5, data: { flags: ask.alone ? EPHEMERAL : 0 } });
          const rolled = yield* Fiber.join(rolling);
          if ("refused" in rolled) {
            yield* send(HttpClientRequest.delete(`${webhook(asked)}/messages/@original`));
            return yield* tellAlone(asked, refusedLine(rolled.refused));
          }
          yield* answer(asked, ask, user.id, rolled);
        }).pipe(Effect.catchCause((cause) => Effect.logWarning("discord_pull_failed", cause)));

      const choices = (data: unknown) =>
        Effect.gen(function* () {
          const asked = Option.getOrUndefined(readAsked(data));
          if (asked === undefined) return;
          const typed = asked.data?.options?.find((o) => o.focused === true)?.value;
          const now = yield* Clock.currentTimeMillis;
          const all = poolChoices(now, yield* people);
          const wanted = typeof typed === "string" ? typed.toLowerCase() : "";
          yield* callback(asked, {
            type: 8,
            data: { choices: all.filter((c) => c.name.toLowerCase().includes(wanted)).slice(0, 25) },
          });
        }).pipe(Effect.catchCause((cause) => Effect.logWarning("discord_choices_failed", cause)));

      const purse = (data: unknown) =>
        Effect.gen(function* () {
          const asked = Option.getOrUndefined(readAsked(data));
          const user = asked === undefined ? undefined : userOf(asked);
          const discord = Option.getOrUndefined(Schema.decodeUnknownOption(DiscordId)(user?.id));
          if (asked === undefined || user === undefined || discord === undefined) return;
          const playing = yield* playerOf(discord, user.global_name ?? user.username ?? "Someone");
          const opened = yield* play.open(playing, GAMES.pulls);
          const view = opened.status === "open" ? readView(opened.view) : null;
          if (opened.status !== "open" || view === null) return;
          const banner = `Top prize on banners: ${pityLine(view.counters.banner)}`;
          yield* tellAlone(
            asked,
            [
              standLine(view, GROVE, opened.purse).replace("Top prize:", "Top prize in Evergreen:"),
              banner,
              "Pull with `/pull`.",
            ].join("\n"),
          );
        }).pipe(Effect.catchCause((cause) => Effect.logWarning("discord_purse_failed", cause)));

      return DiscordPulls.of({ pull, choices, purse });
    }),
  );
}

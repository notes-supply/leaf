/**
 * Critters from Discord, in any server or DM where a player has Leaf's app: `/walk`, `/catch`, `/party`, `/critter`
 * and `/dex`, and their cards' buttons. Each is the game's own command through the play service (the same rules,
 * dice and refusals as the site), so no rule lives here; the cards are `critter-cards.ts` and their pictures the
 * renderer's (`videos.ts`).
 *
 * A command or a press is named by its interaction, so whatever asks again for the same one never throws twice. A
 * refusal is told to the player alone. Only a card's player may press its buttons.
 */
import { parsePlayerId, whole } from "@sequoia-leaf/core";
import { NUMBERS } from "@sequoia-leaf/critters/numbers.ts";
import { PLACES } from "@sequoia-leaf/critters/places.ts";
import { FOR_SALE, type Jar, JARS } from "@sequoia-leaf/critters/shapes.ts";
import { Clock, Context, Effect, Exit, Fiber, Layer, Option, Schema } from "effect";

import { PlayerNames } from "../game/names.ts";
import { GAMES } from "../play/games.ts";
import { Play, type Playing } from "../play/service.ts";
import { Tuning } from "../tuning/tuning.ts";
import { DiscordId } from "../wire.ts";
import {
  ANSWER_WITHIN,
  answering,
  type Asked,
  discordOf,
  EPHEMERAL,
  nameOf,
  optionOf,
  pace,
  pressedAlone,
  readAsked,
  typedIn,
  userOf,
  withFile,
} from "./answering.ts";
import {
  aimOf,
  bagCard,
  boughtLine,
  type Card,
  catchCard,
  critterCard,
  dexCard,
  homeCard,
  idleCard,
  type Kept,
  lengthWords,
  matchCard,
  namedCard,
  nameModal,
  partyCard,
  payloadOf,
  PREFIX,
  readNotes,
  readView,
  refusedLine,
  type Said,
  startedCard,
  startersCard,
  type View,
  walkingCard,
} from "./critter-cards.ts";
import { Renderer } from "./videos.ts";

const PRIVATE = { type: 5, name: "private", description: "Only you see the answer" } as const;
const BOTH = { type: 1, integration_types: [0, 1], contexts: [0, 1, 2] } as const;

/** Critters' commands, as Discord registers them (`COMMANDS` in `pulls.ts`). */
export const CRITTER_COMMANDS = [
  {
    ...BOTH,
    name: "walk",
    description: "Send your critters on a walk, or see how their walk goes",
    options: [
      {
        type: 3,
        name: "place",
        description: "Where to walk",
        choices: PLACES.map((p) => ({ name: `${p.name} · level ${p.level}`, value: p.id })),
      },
      {
        type: 4,
        name: "length",
        description: "How long to walk",
        choices: NUMBERS.walk.minutes.map((m) => ({ name: lengthWords(m), value: m })),
      },
      { ...PRIVATE, description: "Only you see the answer (yes unless you say no)" },
    ],
  },
  { ...BOTH, name: "catch", description: "Throw jars at the critters your walks met", options: [PRIVATE] },
  {
    ...BOTH,
    name: "party",
    description: "See and change the six critters who walk",
    options: [{ ...PRIVATE, description: "Only you see the answer (yes unless you say no)" }],
  },
  {
    ...BOTH,
    name: "critter",
    description: "Show one of your critters",
    options: [{ type: 3, name: "which", description: "Which critter", autocomplete: true }, PRIVATE],
  },
  { ...BOTH, name: "dex", description: "Every kind of critter you have caught and seen", options: [PRIVATE] },
  {
    ...BOTH,
    name: "match",
    description: "Fight another player's party of your size, every critter at one level, for your rating",
    options: [PRIVATE],
  },
  {
    ...BOTH,
    name: "spar",
    description: "A friendly fight against someone's party: no rating, no xp",
    options: [{ type: 6, name: "who", description: "Whose party to fight", required: true }, PRIVATE],
  },
];

type Name = "walk" | "catch" | "party" | "critter" | "dex" | "match" | "spar";
export const CRITTER_NAMES: readonly Name[] = ["walk", "catch", "party", "critter", "dex", "match", "spar"];
const isName = (v: unknown): v is Name => CRITTER_NAMES.some((n) => n === v);
/** Who sees a command's answer unless the player says: what is shown off is shown to all. */
const ALONE: Readonly<Record<Name, boolean>> = {
  walk: true,
  catch: false,
  party: true,
  critter: false,
  dex: false,
  match: false,
  spar: false,
};
/** The custom ids of Critters' cards start so. */
export const CRITTER_PRESS = `${PREFIX}:`;
const FILE = "critters.png";

type Reply = { readonly refused: string } | { readonly card: Card } | { readonly modal: unknown };
type Drawn = Exclude<Reply, { readonly card: Card }> | { readonly card: Card; readonly bytes: Uint8Array | null };
/** What one of the game's commands came to. */
type Acted =
  { readonly refused: string } | { readonly notes: readonly Said[]; readonly view: View; readonly coins: number };

/** What a handler knows of who asked: their Discord id, the player they play as, and whether the answer is theirs alone. */
interface Asking {
  readonly asked: Asked;
  readonly owner: string;
  readonly playing: Playing;
  readonly alone: boolean;
  /** Their name as Discord shows it, for their side of a match's picture. */
  readonly name: string;
}

const isJar = (v: unknown): v is Jar => JARS.some((j) => j === v);
const numberOf = (v: string | undefined): number | undefined => {
  const n = Number(v);
  return v !== undefined && v !== "" && Number.isInteger(n) ? n : undefined;
};

/** The first note of a kind a command left. */
const noteOf = <T extends Said["t"]>(notes: readonly Said[], t: T) =>
  notes.find((n): n is Extract<Said, { readonly t: T }> => n.t === t);

/** What a catch card's button asks: sighting `<n>`, and the `<jar>` ("none" for none) and `<honey>` kept for it. */
const aimed = (args: readonly string[]) => ({
  n: numberOf(args[0]),
  kept: { jar: isJar(args[1]) ? args[1] : null, honey: args[2] === "1" },
});

/** The critter `/critter` asks for: by number, by name, or the party's first. */
const which = (view: View, asked: string | number | boolean | undefined) => {
  const typed = typeof asked === "string" ? asked.trim().toLowerCase() : "";
  const n = numberOf(typed.replace(/^#/, ""));
  if (n !== undefined) return view.hollow.find((h) => h.n === n);
  if (typed !== "")
    return view.hollow.find((h) => [h.form, h.species, h.name?.text ?? ""].some((w) => w.toLowerCase() === typed));
  return view.hollow.find((h) => h.n === view.party[0]) ?? view.hollow[0];
};

const refusal = (code: string) => ({
  type: 4,
  data: { content: refusedLine(code), flags: EPHEMERAL, allowed_mentions: { parse: [] } },
});

export class DiscordCritters extends Context.Service<
  DiscordCritters,
  {
    /** A slash command: `/walk`, `/catch`, `/party`, `/critter`, `/dex`. */
    readonly command: (data: unknown) => Effect.Effect<void>;
    /** A press of a card's button or select, or a modal sent. */
    readonly press: (data: unknown) => Effect.Effect<void>;
    /** `/critter`'s critters as they are typed. */
    readonly choices: (data: unknown) => Effect.Effect<void>;
  }
>()("leaf/DiscordCritters") {
  static readonly layer = Layer.effect(
    DiscordCritters,
    Effect.gen(function* () {
      const play = yield* Play;
      const names = yield* PlayerNames;
      const tuning = yield* Tuning;
      const renderer = yield* Renderer;
      const talk = yield* answering("critters");
      const paced = pace();

      const look = (playing: Playing) =>
        Effect.map(play.open(playing, GAMES.critters), (opened) =>
          opened.status === "open"
            ? Option.map(readView(opened.view), (view) => ({ view, coins: opened.purse.coins }))
            : Option.none(),
        );
      /** One of the game's commands, named by the interaction. */
      const act = (c: Asking, command: Record<string, unknown>): Effect.Effect<Acted> =>
        Effect.map(play.send(c.playing, GAMES.critters, [{ ...command, id: `discord:${c.asked.id}` }]), (batch) => {
          if (batch.status === "slow") return { refused: "slow" };
          if (batch.status !== "done") return { refused: "unreadable" };
          const [result] = batch.results;
          const view = Option.getOrUndefined(readView(batch.view));
          if (result === undefined || view === undefined) return { refused: "unreadable" };
          if ("refused" in result) return { refused: result.refused };
          return { notes: readNotes(result.notes), view, coins: batch.purse.coins };
        });
      const seen = (
        c: Asking,
        then: (view: View, coins: number) => Effect.Effect<Reply> | Reply,
      ): Effect.Effect<Reply> =>
        Effect.flatMap(look(c.playing), (got) => {
          if (Option.isNone(got)) return Effect.succeed<Reply>({ refused: "unreadable" });
          if (got.value.view.starters.length > 0)
            return Effect.succeed<Reply>({ card: startersCard(c.owner, got.value.view) });
          const next = then(got.value.view, got.value.coins);
          return Effect.isEffect(next) ? next : Effect.succeed(next);
        });

      // ---------- walks ----------

      const setOff = (c: Asking, view: View, place: string, minutes: number): Effect.Effect<Reply> =>
        Effect.gen(function* () {
          // Sap carried and not used comes home with the party, so a walk carries all it may: what the bag holds, and
          // what a walk that came home by itself brings back as this command welcomes it.
          const coming = view.walk !== null && view.walk.home !== null ? view.walk.sap : 0;
          const sap = Math.min(view.bag.sap + coming, NUMBERS.bag, NUMBERS.walk.sap);
          const done = yield* act(c, { do: "walk", place, minutes, sap });
          if ("refused" in done) return done;
          const went = noteOf(done.notes, "set_off");
          const back = noteOf(done.notes, "home");
          if (went === undefined) return { refused: "unreadable" };
          const brought = back === undefined ? null : `The last walk brought home ${whole(back.walk.coins)} Coins.`;
          return { card: walkingCard(c.owner, done.view, went.walk, "Your party set off for", c.alone, brought) };
        });
      const callHome = (c: Asking): Effect.Effect<Reply> =>
        Effect.map(act(c, { do: "home" }), (done): Reply => {
          if ("refused" in done) return done;
          const back = noteOf(done.notes, "home");
          return back === undefined
            ? { refused: "unreadable" }
            : { card: homeCard(c.owner, done.view, back.walk, c.alone) };
        });
      const walk = (c: Asking): Effect.Effect<Reply> =>
        seen(c, (view) => {
          const place = optionOf(c.asked, "place");
          const length = optionOf(c.asked, "length");
          const minutes = typeof length === "number" ? length : 60;
          if (view.walk !== null && view.walk.home === null)
            return {
              card: walkingCard(
                c.owner,
                view,
                view.walk,
                "Your party is walking in",
                c.alone,
                typeof place === "string" ? "It is out already. Bring it home first to walk somewhere else." : null,
              ),
            };
          if (typeof place === "string") return setOff(c, view, place, minutes);
          // A walk that came home by itself is welcomed by looking at it: its Coins paid, its sap back in the bag.
          if (view.walk !== null) return callHome(c);
          return { card: idleCard(c.owner, view, c.alone) };
        });

      // ---------- catching ----------

      /** The catch card on sighting `n` (the first if none), keeping its jar and honey only if `kept` is said. */
      const catching = (c: Asking, n?: number, kept?: Kept): Effect.Effect<Reply> =>
        seen(c, (view) => ({ card: catchCard(c.owner, view, aimOf(view, n, kept), c.alone) }));
      const toss = (c: Asking, want: ReturnType<typeof aimed>): Effect.Effect<Reply> =>
        seen(c, (before) =>
          Effect.gen(function* () {
            const x = before.sightings.find((s) => s.n === want.n);
            if (x === undefined) return { refused: "no_such_sighting" };
            if (want.kept.jar === null) return { refused: "no_jar" };
            const done = yield* act(c, { do: "throw", sighting: x.n, jar: want.kept.jar, honey: want.kept.honey });
            if ("refused" in done) return done;
            const caught = noteOf(done.notes, "caught");
            const slipped = noteOf(done.notes, "slipped");
            const thrown = caught
              ? {
                  t: "caught" as const,
                  critter: caught.critter,
                  isNew: !before.caught.includes(caught.critter.species),
                }
              : { t: "slipped" as const, species: x.species, throwsLeft: slipped?.throwsLeft ?? 0 };
            // A slip keeps the jar and honey on the same sighting; a card that moves on starts again on clay.
            const next = aimOf(done.view, x.n, want.kept);
            return { card: catchCard(c.owner, done.view, next, c.alone, thrown) };
          }),
        );
      const buy = (c: Asking, item: string | undefined, count: number | undefined): Effect.Effect<Reply> =>
        Effect.gen(function* () {
          const sold = FOR_SALE.find((f) => f === item);
          if (sold === undefined || count === undefined) return { refused: "unreadable" };
          const done = yield* act(c, { do: "buy", item: sold, count });
          if ("refused" in done) return done;
          const bought = noteOf(done.notes, "bought");
          const head = bought === undefined ? null : boughtLine(bought.item, bought.count, bought.coins);
          return { card: { ...bagCard(c.owner, done.view, done.coins, head), fresh: false } };
        });

      // ---------- the party, one critter, names ----------

      const party = (c: Asking, ns: readonly string[]): Effect.Effect<Reply> =>
        Effect.gen(function* () {
          const done = yield* act(c, { do: "party", ns: ns.map(Number) });
          if ("refused" in done) return done;
          return { card: partyCard(c.owner, done.view, c.alone, "Your party is set.") };
        });
      const critter = (c: Asking): Effect.Effect<Reply> =>
        seen(c, (view) =>
          Effect.gen(function* () {
            const one = which(view, optionOf(c.asked, "which"));
            if (one === undefined) return { refused: "no_such_critter" };
            const by = parsePlayerId(one.met.by);
            const named = by === undefined ? null : ((yield* names.of([by])).get(by) ?? null);
            return { card: critterCard(c.owner, one, named, c.alone) };
          }),
        );
      const named = (c: Asking, n: number | undefined): Effect.Effect<Reply> =>
        Effect.gen(function* () {
          const name = typedIn(c.asked, "name") ?? "";
          const done = yield* act(c, { do: "name", n, name });
          if ("refused" in done) return done;
          const said = noteOf(done.notes, "named");
          const one = done.view.hollow.find((h) => h.n === n);
          return said === undefined || one === undefined
            ? { refused: "unreadable" }
            : { card: namedCard(one, said.name) };
        });

      // ---------- matches ----------

      const fight = (c: Asking, command: { readonly do: "match" } | { readonly do: "spar"; readonly with: string }) =>
        seen(c, () =>
          Effect.map(act(c, command), (done): Reply => {
            if ("refused" in done) return done;
            const matched = noteOf(done.notes, "matched");
            return matched === undefined
              ? { refused: "unreadable" }
              : { card: matchCard(c.owner, c.name, matched.match, done.view.battles, c.alone) };
          }),
        );
      /** A spar with the Discord user `/spar` names, if Leaf knows whom they play as. */
      const spar = (c: Asking): Effect.Effect<Reply> =>
        Effect.gen(function* () {
          const who = Option.getOrUndefined(Schema.decodeUnknownOption(DiscordId)(optionOf(c.asked, "who")));
          const them = who === undefined ? Option.none() : yield* talk.playerFound(who);
          if (Option.isNone(them)) return { refused: "never_played" };
          return yield* fight(c, { do: "spar", with: them.value });
        });

      // ---------- answering ----------

      const draw = (reply: Reply) =>
        "card" in reply && reply.card.picture !== null
          ? Effect.map(renderer.picture(reply.card.picture, tuning.discord().waiting), (bytes): Drawn => ({
              card: reply.card,
              bytes,
            }))
          : Effect.succeed<Drawn>("card" in reply ? { card: reply.card, bytes: null } : reply);
      const send = (asked: Asked, card: Card, bytes: Uint8Array | null, how: "new" | "update" | "edit" | "after") => {
        const file = bytes === null ? null : { name: FILE, type: "image/png", bytes };
        const payload = payloadOf(card, file === null ? null : FILE, how === "new" || how === "after");
        if (how === "edit") return talk.editOriginal(asked, withFile(payload, file));
        if (how === "after") return talk.followUp(asked, withFile(payload, file));
        return talk.callbackWith(asked, withFile({ type: how === "new" ? 4 : 7, data: payload }, file));
      };

      /**
       * Answers within Discord's 3 s when it can: a refusal privately, a card in one go with its picture. Past that the
       * answer is put off (seen by whom it was going to be) and sent when it is ready.
       */
      const answer = (asked: Asked, pressed: boolean, alone: boolean, work: Effect.Effect<Reply>) =>
        Effect.gen(function* () {
          const decided = { alone, fresh: !pressed };
          const working = yield* Effect.forkChild(
            work.pipe(
              Effect.tap((reply) =>
                Effect.sync(() => {
                  if ("card" in reply)
                    Object.assign(decided, { alone: reply.card.alone, fresh: !pressed || reply.card.fresh });
                }),
              ),
              Effect.flatMap(draw),
              Effect.catchCause((cause) =>
                Effect.logWarning("discord_critters_failed", cause).pipe(Effect.as<Drawn>({ refused: "unreadable" })),
              ),
            ),
          );
          const early = yield* Fiber.await(working).pipe(Effect.timeoutOption(ANSWER_WITHIN));
          if (Option.isSome(early) && Exit.isSuccess(early.value)) {
            const done = early.value.value;
            if ("refused" in done) return yield* talk.callback(asked, refusal(done.refused));
            if ("modal" in done) return yield* talk.callback(asked, done.modal);
            return yield* send(asked, done.card, done.bytes, !pressed || done.card.fresh ? "new" : "update");
          }
          // A new message, seen by whom the answer is for as far as it is known; or the pressed one, to be edited.
          const putOffNew = decided.fresh;
          yield* talk.callback(
            asked,
            putOffNew ? { type: 5, data: { flags: decided.alone ? EPHEMERAL : 0 } } : { type: 6 },
          );
          const done = yield* Fiber.join(working);
          if ("card" in done)
            return yield* send(asked, done.card, done.bytes, putOffNew || !done.card.fresh ? "edit" : "after");
          if (putOffNew) yield* talk.deleteOriginal(asked);
          yield* talk.tellAlone(asked, "refused" in done ? refusedLine(done.refused) : refusedLine("unreadable"));
        });

      /** Who asked, and whether they may ask now: a player under their asks a minute. */
      const asking = (asked: Asked, alone: boolean) =>
        Effect.gen(function* () {
          const user = userOf(asked);
          const discord = discordOf(asked);
          if (user === undefined || discord === undefined) return null;
          const now = yield* Clock.currentTimeMillis;
          if (!paced(tuning.discord().critters_per_minute, discord, now)) return "slow" as const;
          const playing = yield* talk.playerOf(discord, nameOf(user));
          return { asked, owner: user.id, playing, alone, name: nameOf(user) } satisfies Asking;
        });

      const command = (data: unknown) =>
        Effect.gen(function* () {
          const asked = Option.getOrUndefined(readAsked(data));
          const name = asked?.data?.name;
          if (asked === undefined || !isName(name)) return;
          const said = optionOf(asked, "private");
          const c = yield* asking(asked, typeof said === "boolean" ? said : ALONE[name]);
          if (c === null) return;
          if (c === "slow") return yield* talk.callback(asked, refusal("slow"));
          const work: Record<Name, () => Effect.Effect<Reply>> = {
            walk: () => walk(c),
            catch: () => catching(c),
            party: () => seen(c, (view) => ({ card: partyCard(c.owner, view, c.alone) })),
            critter: () => critter(c),
            dex: () => seen(c, (view) => ({ card: dexCard(c.owner, view, c.alone) })),
            match: () => fight(c, { do: "match" }),
            spar: () => spar(c),
          };
          yield* answer(asked, false, c.alone, work[name]());
        }).pipe(Effect.catchCause((cause) => Effect.logWarning("discord_critters_failed", cause)));

      const press = (data: unknown) =>
        Effect.gen(function* () {
          const asked = Option.getOrUndefined(readAsked(data));
          const [prefix, owner, what = "", ...args] = asked?.data?.custom_id?.split(":") ?? [];
          if (asked === undefined || prefix !== PREFIX) return;
          if (userOf(asked)?.id !== owner) return yield* talk.callback(asked, refusal("not_yours"));
          const c = yield* asking(asked, pressedAlone(asked));
          if (c === null) return;
          if (c === "slow") return yield* talk.callback(asked, refusal("slow"));
          const value = asked.data?.values?.[0];
          const work = (): Effect.Effect<Reply> => {
            switch (what) {
              case "st":
                return Effect.map(act(c, { do: "start", species: args[0] }), (done): Reply => {
                  if ("refused" in done) return done;
                  const started = noteOf(done.notes, "started");
                  return started === undefined ? { refused: "unreadable" } : { card: startedCard(started.critter) };
                });
              case "wh":
                return callHome(c);
              case "wa":
                return seen(c, (view) => setOff(c, view, args[0] ?? "", numberOf(args[1]) ?? 60));
              case "wp":
                return seen(c, (view) => setOff(c, view, value ?? "", 60));
              case "cs":
                return catching(c, numberOf(value));
              case "cj":
              case "ch": {
                const want = aimed(args);
                return catching(c, want.n, want.kept);
              }
              case "ct":
                return toss(c, aimed(args));
              case "bg":
                return seen(c, (view, coins) => ({ card: bagCard(c.owner, view, coins) }));
              case "by":
                return buy(c, args[0], numberOf(args[1]));
              case "pt":
                return party(c, asked.data?.values ?? []);
              case "nm":
                return seen(c, (view) => {
                  const one = view.hollow.find((h) => h.n === numberOf(args[0]));
                  return one === undefined ? { refused: "no_such_critter" } : { modal: nameModal(c.owner, one) };
                });
              case "mt":
                return fight(c, { do: "match" });
              case "sp":
                return fight(c, { do: "spar", with: args[0] ?? "" });
              case "nn":
                return named(c, numberOf(args[0]));
              default:
                return Effect.succeed({ refused: "unreadable" });
            }
          };
          yield* answer(asked, true, c.alone, work());
        }).pipe(Effect.catchCause((cause) => Effect.logWarning("discord_critters_failed", cause)));

      const choices = (data: unknown) =>
        Effect.gen(function* () {
          const asked = Option.getOrUndefined(readAsked(data));
          const user = asked === undefined ? undefined : userOf(asked);
          const discord = asked === undefined ? undefined : discordOf(asked);
          if (asked === undefined || user === undefined || discord === undefined) return;
          const playing = yield* talk.playerOf(discord, nameOf(user));
          const got = yield* look(playing);
          const typed = String(asked.data?.options?.find((o) => o.focused === true)?.value ?? "").toLowerCase();
          const hollow = Option.isSome(got) ? got.value.view.hollow : [];
          const walking = Option.isSome(got) ? got.value.view.party : [];
          // Only the player typing sees these, so a nickname may be said here.
          const offered = hollow
            .filter(
              (h) =>
                typed === "" || [h.form, h.name?.text ?? "", `#${h.n}`].some((w) => w.toLowerCase().includes(typed)),
            )
            .toSorted((a, b) => Number(walking.includes(b.n)) - Number(walking.includes(a.n)) || b.level - a.level)
            .slice(0, 25)
            .map((h) => ({
              name: `${h.name === undefined ? h.form : `${h.name.text} (${h.form})`} · level ${h.level} · #${h.n}`,
              value: String(h.n),
            }));
          yield* talk.callback(asked, { type: 8, data: { choices: offered } });
        }).pipe(Effect.catchCause((cause) => Effect.logWarning("discord_critters_failed", cause)));

      return DiscordCritters.of({ command, press, choices });
    }),
  );
}

/**
 * Critters as Leaf plays them: a player keeps critters in their hollow, sends a party of up to six on a
 * walk that plays out while they are away (`walk.ts`), and throws jars at the sightings it leaves. Leaf
 * never touches chance here: jars, sap and honey are bought with Coins or found, and a critter is never
 * bought. Everyone plays the same game. It pays Coins (a walk's wins, when it is welcomed home) and never
 * Leaf; every Coin moves through `Done`, under Leaf's caps.
 *
 * Dice are Leaf's: a throw rolls on the command's own (`Ctx.seed`), and a walk takes its dice from the
 * command that sends it, which the page is never shown.
 */
import {
  chance,
  type Ctx,
  type Done,
  type Game,
  type Kept,
  type Meeting,
  mix,
  parsePlayerId,
  type Refused,
  tidy,
} from "@sequoia-leaf/core";
import type { Rarity } from "@sequoia-leaf/raid/content/catalog.ts";

import { formNameOf, levelOf, withForms, XP_MOST, xpAt } from "./grow.ts";
import {
  dayOf,
  fightersOf,
  keptOf,
  NO_BATTLES,
  ownSlot,
  ratingChange,
  setupOf,
  sizeSlot,
  standingOf,
  xpOf,
} from "./match.ts";
import { NUMBERS } from "./numbers.ts";
import { placeOf } from "./places.ts";
import {
  type Bag,
  type Battles,
  type Critter,
  FOR_SALE,
  type ForSale,
  ITEMS,
  type Jar,
  JARS,
  type KeptParty,
  type Match,
  type SetOff,
  type Sighting,
  type Species,
  type SpeciesId,
  type State,
  type Stood,
  type Stretch,
  type Walk,
} from "./shapes.ts";
import { SPECIES } from "./species.ts";
import { between, type Moved, type Offer } from "./trade.ts";
import { advance, endOf, type Kit, kitOf } from "./walk.ts";
import type { Why } from "./words.ts";

export type { Match, State, Stood } from "./shapes.ts";

// ---------- commands ----------

export type Command =
  /** Once: take one of the starters. */
  | { readonly do: "start"; readonly species: SpeciesId }
  /** Who walks: up to six of the hollow, in order. */
  | { readonly do: "party"; readonly ns: readonly number[] }
  /** Send the party to a place for one of the walk lengths, carrying `sap` from the bag. */
  | { readonly do: "walk"; readonly place: string; readonly minutes: number; readonly sap: number }
  /** Bring the party home: end the walk now if it is out, keeping what happened, and welcome it. */
  | { readonly do: "home" }
  | { readonly do: "throw"; readonly sighting: number; readonly jar: Jar; readonly honey: boolean }
  | { readonly do: "leave"; readonly sighting: number }
  /** A nickname; an empty one takes it away. */
  | { readonly do: "name"; readonly n: number; readonly name: string }
  | { readonly do: "free"; readonly n: number }
  | { readonly do: "buy"; readonly item: ForSale; readonly count: number }
  /** A rated match: the party against one of its own size kept by another player, whom Leaf picks; fought level. */
  | { readonly do: "match" }
  /** A friendly match against the party a named player (by their player id) last kept, of any size: no rating, no xp. */
  | { readonly do: "spar"; readonly with: string };

export { REFUSALS, type Why } from "./words.ts";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const whole = (v: unknown, least: number, most = Number.MAX_SAFE_INTEGER): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= least && v <= most;
const isName = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64;
const isOf = <T extends string>(list: readonly T[], v: unknown): v is T => list.some((x) => x === v);
const isMinutes = (v: unknown): v is number => NUMBERS.walk.minutes.some((m) => m === v);

/** A command off the wire, or null. Fields it does not use (the command's id) are let be. */
export function readCommand(v: unknown): Command | null {
  if (!isRecord(v)) return null;
  switch (v.do) {
    case "start":
      return isName(v.species) ? { do: "start", species: v.species } : null;
    case "party": {
      const { ns } = v;
      if (!Array.isArray(ns) || ns.length < 1 || ns.length > NUMBERS.party) return null;
      const kept = ns.filter((n): n is number => whole(n, 1));
      return kept.length === ns.length && new Set(kept).size === kept.length ? { do: "party", ns: kept } : null;
    }
    case "walk":
      return isName(v.place) && isMinutes(v.minutes) && whole(v.sap, 0, NUMBERS.walk.sap)
        ? { do: "walk", place: v.place, minutes: v.minutes, sap: v.sap }
        : null;
    case "home":
      return { do: "home" };
    case "throw":
      return whole(v.sighting, 1) && isOf(JARS, v.jar) && (v.honey === undefined || typeof v.honey === "boolean")
        ? { do: "throw", sighting: v.sighting, jar: v.jar, honey: v.honey === true }
        : null;
    case "leave":
      return whole(v.sighting, 1) ? { do: "leave", sighting: v.sighting } : null;
    case "name":
      return whole(v.n, 1) && typeof v.name === "string" && v.name.length <= 200
        ? { do: "name", n: v.n, name: v.name }
        : null;
    case "free":
      return whole(v.n, 1) ? { do: "free", n: v.n } : null;
    case "buy":
      return isOf(FOR_SALE, v.item) && whole(v.count, 1, NUMBERS.buy)
        ? { do: "buy", item: v.item, count: v.count }
        : null;
    case "match":
      return { do: "match" };
    case "spar":
      return isName(v.with) ? { do: "spar", with: v.with } : null;
    default:
      return null;
  }
}

// ---------- what the page is shown ----------

/** A critter as its owner is shown it: its level, its form's name, and xp from this level to the next (null at the top). */
export interface CritterView {
  readonly n: number;
  readonly species: SpeciesId;
  readonly form: string;
  readonly level: number;
  readonly xp: number;
  readonly toNext: number | null;
  readonly moonlit: boolean;
  readonly met: Critter["met"];
  /** The nickname its owner gave it: shown to its owner and to nobody else until names are moderated. */
  readonly name?: { readonly text: string; readonly shownTo: "owner" };
}

/** A sighting, with what each jar would catch it at now, without honey and with it (0 to 1). */
export interface SightingView extends Sighting {
  readonly odds: Readonly<Record<Jar, { readonly plain: number; readonly honey: number }>>;
}

/** A walk as its party's owner is shown it: everything but its dice, and when it comes home by itself. */
export interface WalkView {
  readonly n: number;
  readonly place: string;
  readonly from: number;
  readonly until: number;
  readonly minutes: number;
  readonly sap: number;
  readonly stretches: readonly Stretch[];
  readonly coins: number;
  readonly home: Walk["home"];
  /** Each of the party as it set off, by its number: what the walk brought is a critter's xp now less this. */
  readonly setOff: readonly SetOff[];
}

/** A player's matches as they are shown them. */
export interface BattlesView {
  /** Their Elo rating: it moves only with rated matches. */
  readonly rating: number;
  readonly won: number;
  readonly lost: number;
  readonly drawn: number;
  /** The size of party a match meets (the party's own), or null under 3 critters. */
  readonly size: number | null;
  /** The level every critter on both sides fights a match or a spar at, whatever its own. */
  readonly level: number;
  /** Rated matches left today that pay xp, of the most a day. */
  readonly paid: { readonly left: number; readonly most: number };
  /** The latest matches and spars, newest last, each with what a page needs to replay it (`setupOf`). */
  readonly matches: readonly Match[];
}

export interface CrittersView {
  /** The species `start` takes, until the player has started. */
  readonly starters: readonly SpeciesId[];
  readonly hollow: readonly CritterView[];
  readonly party: readonly number[];
  readonly walk: WalkView | null;
  readonly sightings: readonly SightingView[];
  readonly bag: Bag;
  /** When the next clay jar comes back, or null while the bag holds the most that come back. */
  readonly clay: { readonly next: number | null; readonly most: number };
  readonly seen: readonly SpeciesId[];
  readonly caught: readonly SpeciesId[];
  /** The forms of each species ever held, by number from 1: the dex shows each of them. */
  readonly forms: State["forms"];
  readonly battles: BattlesView;
}

/** What a done command tells the page. */
export type Note =
  | { readonly t: "started"; readonly critter: CritterView }
  | { readonly t: "party"; readonly party: readonly number[] }
  | { readonly t: "set_off"; readonly walk: WalkView }
  | { readonly t: "home"; readonly walk: WalkView }
  | { readonly t: "caught"; readonly sighting: number; readonly critter: CritterView }
  | { readonly t: "slipped"; readonly sighting: number; readonly throwsLeft: number }
  | { readonly t: "left"; readonly sighting: number }
  | { readonly t: "named"; readonly n: number; readonly name: string | null }
  | { readonly t: "freed"; readonly n: number }
  | { readonly t: "bought"; readonly item: ForSale; readonly count: number; readonly coins: number }
  | { readonly t: "matched"; readonly match: Match };

/** The chance one throw catches, 0 to 1: the rarity's base times the jar, honey's points, and points for each throw slipped before. */
export function catchChance(rarity: Rarity, jar: Jar, honey: boolean, slipped: number): number {
  const c = NUMBERS.catch;
  return Math.min(100, c.base[rarity] * c.jar[jar] + (honey ? c.honey : 0) + c.slipped * slipped) / 100;
}

// ---------- the game ----------

type Answer = Done<State, Note> | Refused;
const no = (why: Why): Refused => ({ refused: why });

const walkView = (w: Walk): WalkView => ({
  n: w.n,
  place: w.place,
  from: w.from,
  until: endOf(w),
  minutes: w.minutes,
  sap: w.sap,
  stretches: w.stretches,
  coins: w.coins,
  home: w.home,
  setOff: w.setOff,
});
const has = (s: State, n: number): Critter | undefined => s.hollow.find((c) => c.n === n);
const isOut = (s: State): boolean => s.walk !== null && s.walk.home === null;

/** A walk that has come home or been called home, welcomed: its sap back in the bag, its Coins paid. */
const welcome = (s: State, w: Walk): Done<State, Note> => ({
  state: { ...s, walk: null, bag: { ...s.bag, sap: Math.min(NUMBERS.bag, s.bag.sap + w.sap) } },
  notes: [{ t: "home", walk: walkView(w) }],
  coins: w.coins > 0 ? [{ amount: w.coins, reason: "Critters: what a walk brought home", key: `walk:${w.n}` }] : [],
});

function name(s: State, n: number, text: string): Answer {
  if (has(s, n) === undefined) return no("no_such_critter");
  const tidied = tidy(text, NUMBERS.name);
  if (!tidied.ok && tidied.why === "too_long") return no("name_too_long");
  const named = tidied.ok ? tidied.text : null;
  const hollow = s.hollow.map((c) => {
    if (c.n !== n) return c;
    const { name: _, ...rest } = c;
    return named === null ? rest : { ...rest, name: named };
  });
  return { state: { ...s, hollow }, notes: [{ t: "named", n, name: named }] };
}

function free(s: State, n: number): Answer {
  if (has(s, n) === undefined) return no("no_such_critter");
  if (s.hollow.length === 1) return no("last_critter");
  if (isOut(s) && s.party.includes(n)) return no("walking");
  const state = { ...s, hollow: s.hollow.filter((c) => c.n !== n), party: s.party.filter((p) => p !== n) };
  return { state, notes: [{ t: "freed", n }] };
}

function callHome(s: State, now: number): Answer {
  const w = s.walk;
  if (w === null) return no("not_walking");
  return welcome(s, w.home === null ? { ...w, home: { at: now, why: "called" } } : w);
}

function buy(s: State, item: ForSale, count: number): Answer {
  if (s.bag[item] + count > NUMBERS.bag) return no("bag_full");
  const coins = NUMBERS.prices[item] * count;
  return {
    state: { ...s, bag: { ...s.bag, [item]: s.bag[item] + count }, next: s.next + 1 },
    notes: [{ t: "bought", item, count, coins }],
    coins: [{ amount: -coins, reason: `Critters: ${count} ${item}`, key: `buy:${s.next}` }],
  };
}

/** Critters as Leaf runs it: a game that trades (`between`), meets kept parties (`meets`) and has a board (`standing`). */
export type Critters = Game<State, Command, CrittersView, Note, never, never, Offer, readonly Moved[]> &
  Required<Pick<Game<State, Command, CrittersView, Note>, "meets" | "standing">>;

/** The rules run with a table of species: Leaf's with `SPECIES`, the tests' with their own. A trade is `between` (`trade.ts`). */
export function critters(species: readonly Species[]): Critters {
  const kit: Kit = kitOf(species);
  const starters = species.filter((s) => s.starter === true).map((s) => s.id);

  const critterView = (c: Critter): CritterView => {
    const level = levelOf(c.xp);
    const kind = kit.species.get(c.species);
    return {
      n: c.n,
      species: c.species,
      form: formNameOf(kind, c.species, level),
      level,
      xp: c.xp,
      toNext: c.xp >= XP_MOST ? null : xpAt(level + 1) - c.xp,
      moonlit: c.moonlit,
      met: c.met,
      ...(c.name === undefined ? {} : { name: { text: c.name, shownTo: "owner" as const } }),
    };
  };
  const oddsOf = (s: State, x: Sighting): SightingView["odds"] => {
    const rarity = kit.species.get(x.species)?.rarity;
    const slipped = s.slipped[x.species] ?? 0;
    const at = (jar: Jar) =>
      rarity === undefined
        ? { plain: 0, honey: 0 }
        : { plain: catchChance(rarity, jar, false, slipped), honey: catchChance(rarity, jar, true, slipped) };
    return { clay: at("clay"), glass: at("glass"), amber: at("amber") };
  };

  function start(s: State, id: SpeciesId, ctx: Ctx): Answer {
    if (s.hollow.length > 0) return no("started");
    if (!starters.includes(id)) return no("not_a_starter");
    const critter: Critter = {
      n: s.next,
      species: id,
      moonlit: false,
      xp: xpAt(NUMBERS.starterLevel),
      met: { at: ctx.now, place: "start", by: ctx.player.id, n: s.next },
    };
    const state = { ...s, hollow: [critter], party: [critter.n], seen: [id], caught: [id], next: s.next + 1 };
    return { state, notes: [{ t: "started", critter: critterView(critter) }] };
  }

  function walk(s: State, c: Extract<Command, { do: "walk" }>, ctx: Ctx): Answer {
    if (isOut(s)) return no("walking");
    if (placeOf(c.place) === undefined) return no("no_such_place");
    if (s.party.length === 0) return no("no_party");
    const back = s.walk === null ? null : welcome(s, s.walk);
    const was = back?.state ?? s;
    if (was.bag.sap < c.sap) return no("not_enough_sap");
    const w: Walk = {
      n: was.next,
      place: c.place,
      from: ctx.now,
      minutes: c.minutes,
      sap: c.sap,
      seed: mix(ctx.seed >>> 0, 0x3a1c),
      stretches: [],
      coins: 0,
      home: null,
      setOff: was.party.flatMap((n) => {
        const walker = has(was, n);
        return walker ? [{ n, xp: walker.xp }] : [];
      }),
    };
    return {
      state: { ...was, walk: w, bag: { ...was.bag, sap: was.bag.sap - c.sap }, next: was.next + 1 },
      notes: [...(back?.notes ?? []), { t: "set_off", walk: walkView(w) }],
      coins: back?.coins ?? [],
    };
  }

  function toss(s: State, c: Extract<Command, { do: "throw" }>, ctx: Ctx): Answer {
    const x = s.sightings.find((o) => o.n === c.sighting);
    const kind = x && kit.species.get(x.species);
    if (x === undefined || kind === undefined) return no("no_such_sighting");
    if (s.bag[c.jar] < 1) return no("no_jar");
    if (c.honey && s.bag.honey < 1) return no("no_honey");
    if (s.hollow.length >= NUMBERS.hollow) return no("hollow_full");
    const slipped = s.slipped[x.species] ?? 0;
    const bag = { ...s.bag, [c.jar]: s.bag[c.jar] - 1, honey: s.bag.honey - (c.honey ? 1 : 0) };
    const roll = chance({ rng: mix(ctx.seed >>> 0, 0x7a2) });
    const others = s.sightings.filter((o) => o.n !== x.n);
    if (roll < catchChance(kind.rarity, c.jar, c.honey, slipped)) {
      const critter: Critter = {
        n: x.n,
        species: x.species,
        moonlit: x.moonlit,
        xp: xpAt(x.level),
        met: { at: ctx.now, place: x.place, by: ctx.player.id, n: x.n },
      };
      const { [x.species]: _, ...rest } = s.slipped;
      const state: State = {
        ...s,
        bag,
        sightings: others,
        hollow: [...s.hollow, critter],
        caught: s.caught.includes(x.species) ? s.caught : [...s.caught, x.species],
        slipped: rest,
      };
      return { state, notes: [{ t: "caught", sighting: x.n, critter: critterView(critter) }] };
    }
    const throws = x.throws + 1;
    const left = NUMBERS.throws - throws;
    const sightings = left > 0 ? s.sightings.map((o) => (o.n === x.n ? { ...o, throws } : o)) : others;
    return {
      state: { ...s, bag, sightings, slipped: { ...s.slipped, [x.species]: slipped + 1 } },
      notes: [{ t: "slipped", sighting: x.n, throwsLeft: Math.max(0, left) }],
    };
  }

  /**
   * A match or a spar: one fight against the party Leaf met for it (`ctx.met`), which is only read. A match moves
   * the rating by Elo and pays xp for the day's first few; a spar changes nothing but the list of matches.
   */
  function fight(s: State, c: Extract<Command, { do: "match" | "spar" }>, ctx: Ctx): Answer {
    const ours = standingOf(kit, s);
    if (ours === null) return no("small_party");
    if (isOut(s)) return no("walking");
    const named = c.do === "spar" ? parsePlayerId(c.with) : undefined;
    if (c.do === "spar" && named === undefined) return no("no_such_player");
    if (named === ctx.player.id) return no("yourself");
    const { met } = ctx;
    const theirs = met === undefined || (named !== undefined && met.player !== named) ? null : readKept(met.data);
    const { level } = NUMBERS.match;
    if (met === undefined || theirs === null || fightersOf(kit, theirs.party, level).length === 0)
      return no(c.do === "spar" ? "no_party_kept" : "nobody_to_meet");
    const seed = mix(ctx.seed >>> 0, 0x5ba7);
    const { result } = kit.fights.fight(setupOf(kit, { ours, theirs: theirs.party, level, seed, at: ctx.now }));
    const b = s.battles;
    const rated = c.do === "match";
    const today = dayOf(ctx.now);
    const paid = b.day === today ? b.paid : 0;
    const xp = rated && paid < NUMBERS.match.paidADay ? xpOf(ours, result) : 0;
    const now = b.rating + (rated ? ratingChange(b.rating, theirs.rating, result) : 0);
    const match: Match = {
      at: ctx.now,
      kind: c.do,
      with: { id: met.player, name: met.name },
      ours,
      theirs: theirs.party,
      result,
      level,
      rating: rated ? { was: b.rating, now, theirs: theirs.rating } : null,
      xp,
      seed,
    };
    const matches = [...b.matches, match].slice(-NUMBERS.match.shown);
    const battles: Battles = rated
      ? {
          ...b,
          rating: now,
          won: b.won + (result === "win" ? 1 : 0),
          lost: b.lost + (result === "loss" ? 1 : 0),
          drawn: b.drawn + (result === "draw" ? 1 : 0),
          day: today,
          paid: paid + (paid < NUMBERS.match.paidADay ? 1 : 0),
          last: met.player,
          matches,
        }
      : { ...b, matches };
    const hollow =
      xp === 0
        ? s.hollow
        : s.hollow.map((h) => (s.party.includes(h.n) ? { ...h, xp: Math.min(XP_MOST, h.xp + xp) } : h));
    return { state: { ...s, hollow, battles }, notes: [{ t: "matched", match }] };
  }

  /** Where a match or a spar meets a kept party: one of its own size, never whom it met last; or the named player's. */
  function meets(s: State, c: Command): Meeting | null {
    if (c.do !== "match" && c.do !== "spar") return null;
    const party = standingOf(kit, s);
    if (party === null || isOut(s)) return null;
    if (c.do === "match") return { slot: sizeSlot(party), avoid: s.battles.last === null ? [] : [s.battles.last] };
    const named = parsePlayerId(c.with);
    return named === undefined ? null : { slot: ownSlot(named), avoid: [] };
  }

  /** A done command, and the party kept anew under its size and its owner when it has changed or grown since last kept. */
  function keeping(done: Done<State, Note>, player: string): Done<State, Note> {
    const party = keptOf(kit, done.state);
    const was = done.state.battles.kept;
    if (party === null || (was !== null && JSON.stringify(was) === JSON.stringify(party))) return done;
    const keep: Kept[] = [
      { slot: sizeSlot(party.party), data: party },
      { slot: ownSlot(player), data: party },
    ];
    return { ...done, state: { ...done.state, battles: { ...done.state.battles, kept: party } }, keep };
  }

  function apply(state: State, c: Command, ctx: Ctx): Answer {
    const answer = command(state, c, ctx);
    if ("refused" in answer) return answer;
    const done = keeping(answer, ctx.player.id);
    return { ...done, state: withForms(kit.species, done.state) };
  }

  function command(state: State, c: Command, ctx: Ctx): Answer {
    const s = advance(kit, state, ctx.now);
    if (c.do === "start") return start(s, c.species, ctx);
    if (c.do === "buy") return buy(s, c.item, c.count);
    if (s.hollow.length === 0) return no("not_started");
    switch (c.do) {
      case "party":
        if (isOut(s)) return no("walking");
        if (!c.ns.every((n) => has(s, n) !== undefined)) return no("no_such_critter");
        return { state: { ...s, party: c.ns }, notes: [{ t: "party", party: c.ns }] };
      case "walk":
        return walk(s, c, ctx);
      case "home":
        return callHome(s, ctx.now);
      case "throw":
        return toss(s, c, ctx);
      case "leave":
        if (!s.sightings.some((o) => o.n === c.sighting)) return no("no_such_sighting");
        return {
          state: { ...s, sightings: s.sightings.filter((o) => o.n !== c.sighting) },
          notes: [{ t: "left", sighting: c.sighting }],
        };
      case "name":
        return name(s, c.n, c.name);
      case "free":
        return free(s, c.n);
      case "match":
      case "spar":
        return fight(s, c, ctx);
    }
  }

  const battlesView = (s: State, now: number): BattlesView => {
    const b = s.battles;
    const party = standingOf(kit, s);
    const most = NUMBERS.match.paidADay;
    return {
      rating: b.rating,
      won: b.won,
      lost: b.lost,
      drawn: b.drawn,
      size: party && party.length,
      level: NUMBERS.match.level,
      paid: { left: Math.max(0, most - (b.day === dayOf(now) ? b.paid : 0)), most },
      matches: b.matches,
    };
  };

  const view = (s: State, now: number): CrittersView => ({
    starters: s.hollow.length === 0 ? starters : [],
    hollow: s.hollow.map(critterView),
    party: s.party,
    walk: s.walk && walkView(s.walk),
    sightings: s.sightings.map((x) => ({ ...x, odds: oddsOf(s, x) })),
    bag: s.bag,
    clay: { next: s.bag.clay >= NUMBERS.clay.most ? null : s.clayAt, most: NUMBERS.clay.most },
    seen: s.seen,
    caught: s.caught,
    forms: s.forms,
    battles: battlesView(s, now),
  });

  return {
    id: "critters",
    create: newState,
    advance: (s, ctx) => advance(kit, s, ctx.now),
    apply,
    view: (s, ctx) => view(advance(kit, s, ctx.now), ctx.now),
    // A state stored before forms were kept has those its hollow holds now.
    decode: (text) => {
      const s = decodeState(text);
      return s && withForms(kit.species, s);
    },
    encode: encodeState,
    command: readCommand,
    // A critter got by a trade adds its form to its taker's forms.
    between: (a, b, offer) => {
      const done = between(a, b, offer);
      return "refused" in done
        ? done
        : { ...done, a: withForms(kit.species, done.a), b: withForms(kit.species, done.b) };
    },
    meets,
    // The Elo rating, once a rated match is played; the board shows nobody before.
    standing: ({ battles: b }) => ({
      score: b.won + b.lost + b.drawn > 0 ? b.rating : 0,
      also: { won: b.won, lost: b.lost, drawn: b.drawn },
    }),
  };
}

// ---------- keeping it ----------

const GAME = "critters";
export const CRITTERS_VERSION = 3;

/** A new player: nothing caught yet, a bag to start with, and the first clay jar due back in a while. */
export const newState = (ctx: Pick<Ctx, "now">): State => ({
  v: CRITTERS_VERSION,
  hollow: [],
  party: [],
  walk: null,
  sightings: [],
  bag: NUMBERS.start,
  clayAt: ctx.now + NUMBERS.clay.every,
  seen: [],
  caught: [],
  forms: {},
  slipped: {},
  next: 1,
  battles: NO_BATTLES,
});

export const encodeState = (s: State): string => JSON.stringify({ game: GAME, ...s });

/*
 * Reading what Leaf stored takes the shape every state of this version has and refuses anything else. It
 * names no species, place or number of `NUMBERS`: a critter of a species since gone, a place since gone or
 * a walk of a length no longer offered is kept as it was, never let go.
 */
const list = <T>(v: unknown, read: (x: unknown) => T | null): T[] | null => {
  if (!Array.isArray(v)) return null;
  const out: T[] = [];
  for (const x of v) {
    const one = read(x);
    if (one === null) return null;
    out.push(one);
  }
  return out;
};
const time = (v: unknown): v is number => whole(v, 0);

function critterOf(v: unknown): Critter | null {
  if (!isRecord(v) || !whole(v.n, 1) || !isName(v.species) || typeof v.moonlit !== "boolean") return null;
  const { met } = v;
  if (!whole(v.xp, 0) || !isRecord(met) || !time(met.at) || !isName(met.place) || !isName(met.by)) return null;
  if (v.name !== undefined && (typeof v.name !== "string" || v.name.length > 200)) return null;
  // A critter stored before trading kept no catcher's number: none had been traded, so it is its own.
  if (met.n !== undefined && !whole(met.n, 1)) return null;
  const c = {
    n: v.n,
    species: v.species,
    moonlit: v.moonlit,
    xp: v.xp,
    met: { at: met.at, place: met.place, by: met.by, n: whole(met.n, 1) ? met.n : v.n },
  };
  return typeof v.name === "string" ? { ...c, name: v.name } : c;
}

function sightingOf(v: unknown): Sighting | null {
  if (!isRecord(v) || !whole(v.n, 1) || !isName(v.species) || typeof v.moonlit !== "boolean") return null;
  if (!whole(v.level, 1) || !time(v.at) || !isName(v.place) || !whole(v.throws, 0)) return null;
  return { n: v.n, species: v.species, moonlit: v.moonlit, level: v.level, at: v.at, place: v.place, throws: v.throws };
}

function stretchOf(v: unknown): Stretch | null {
  if (!isRecord(v) || !time(v.at) || (v.found !== undefined && !isOf(ITEMS, v.found))) return null;
  const found = isOf(ITEMS, v.found) ? { found: v.found } : {};
  if (v.meeting === null) return { at: v.at, ...found, meeting: null };
  const m = v.meeting;
  if (!isRecord(m) || typeof m.won !== "boolean" || !whole(m.xp, 0)) return null;
  if ((m.sighting !== undefined && !whole(m.sighting, 1)) || (m.sap !== undefined && m.sap !== true)) return null;
  const wild = list(m.wild, (w) =>
    isRecord(w) && isName(w.species) && whole(w.level, 1) ? { species: w.species, level: w.level } : null,
  );
  if (wild === null) return null;
  const meeting = {
    wild,
    won: m.won,
    xp: m.xp,
    ...(whole(m.sighting, 1) ? { sighting: m.sighting } : {}),
    ...(m.sap === true ? { sap: true as const } : {}),
  };
  return { at: v.at, ...found, meeting };
}

const setOffOf = (v: unknown): SetOff | null =>
  isRecord(v) && whole(v.n, 1) && whole(v.xp, 0) ? { n: v.n, xp: v.xp } : null;

/** A walk as stored; one stored before it kept its party's xp at setting off has `setOff` null, for `decodeState` to fill. */
function walkOf(v: unknown): (Omit<Walk, "setOff"> & { readonly setOff: readonly SetOff[] | null }) | null {
  if (!isRecord(v) || !whole(v.n, 1) || !isName(v.place) || !time(v.from) || !whole(v.minutes, 1)) return null;
  if (!whole(v.sap, 0) || !whole(v.seed, 0, 0xffffffff) || !whole(v.coins, 0)) return null;
  const stretches = list(v.stretches, stretchOf);
  const { home } = v;
  const back =
    home === null
      ? null
      : isRecord(home) && time(home.at) && isOf(["done", "beaten", "called"] as const, home.why)
        ? { at: home.at, why: home.why }
        : undefined;
  const setOff = v.setOff === undefined ? null : list(v.setOff, setOffOf);
  if (stretches === null || back === undefined || (v.setOff !== undefined && setOff === null)) return null;
  return {
    n: v.n,
    place: v.place,
    from: v.from,
    minutes: v.minutes,
    sap: v.sap,
    seed: v.seed,
    stretches,
    coins: v.coins,
    home: back,
    setOff,
  };
}

/**
 * The party's xp at setting off, for a walk stored before it was kept: each critter's xp now less what the walk has
 * paid so far, or its xp now at the top level, where what it was cannot be told.
 */
function setOffFilled(walk: Omit<Walk, "setOff">, hollow: readonly Critter[], party: readonly number[]): SetOff[] {
  const paid = walk.stretches.reduce((sum, x) => sum + (x.meeting?.won ? x.meeting.xp : 0), 0);
  return party.flatMap((n) => {
    const c = hollow.find((h) => h.n === n);
    return c ? [{ n, xp: c.xp >= XP_MOST ? c.xp : Math.max(0, c.xp - paid) }] : [];
  });
}

/** The forms of each species ever held, as a state of version 3 keeps them; null for anything else. */
function formsOf(v: unknown): Record<SpeciesId, readonly number[]> | null {
  if (!isRecord(v)) return null;
  const out: Record<SpeciesId, readonly number[]> = {};
  for (const [id, ns] of Object.entries(v)) {
    const forms = list(ns, (n) => (whole(n, 1) ? n : null));
    if (!isName(id) || forms === null) return null;
    out[id] = forms;
  }
  return out;
}

const int = (v: unknown): v is number => Number.isSafeInteger(v);

function stoodOf(v: unknown): Stood | null {
  if (!isRecord(v) || !isName(v.species) || !isName(v.form) || !whole(v.level, 1) || typeof v.moonlit !== "boolean")
    return null;
  return { species: v.species, form: v.form, level: v.level, moonlit: v.moonlit };
}

/** A kept party, as this player's state remembers it or as Leaf hands another's to a match; null for anything else. */
export function readKept(v: unknown): KeptParty | null {
  if (!isRecord(v) || !int(v.rating)) return null;
  const party = list(v.party, stoodOf);
  return party === null || party.length === 0 ? null : { party, rating: v.rating };
}

function matchOf(v: unknown): Match | null {
  if (!isRecord(v) || !time(v.at) || !isOf(["match", "spar"] as const, v.kind)) return null;
  const w = v.with;
  if (!isRecord(w) || !isName(w.id) || typeof w.name !== "string" || w.name.length > 200) return null;
  if (!isOf(["win", "loss", "draw"] as const, v.result) || !whole(v.level, 1)) return null;
  if (!whole(v.xp, 0) || !whole(v.seed, 0, 0xffffffff)) return null;
  const r = v.rating;
  const rating =
    r === null
      ? null
      : isRecord(r) && int(r.was) && int(r.now) && int(r.theirs)
        ? { was: r.was, now: r.now, theirs: r.theirs }
        : undefined;
  const ours = list(v.ours, stoodOf);
  const theirs = list(v.theirs, stoodOf);
  if (rating === undefined || ours === null || theirs === null) return null;
  return {
    at: v.at,
    kind: v.kind,
    with: { id: w.id, name: w.name },
    ours,
    theirs,
    result: v.result,
    level: v.level,
    rating,
    xp: v.xp,
    seed: v.seed,
  };
}

function battlesOf(v: unknown): Battles | null {
  if (!isRecord(v) || !int(v.rating) || !whole(v.won, 0) || !whole(v.lost, 0) || !whole(v.drawn, 0)) return null;
  if (!whole(v.day, 0) || !whole(v.paid, 0) || (v.last !== null && !isName(v.last))) return null;
  const kept = v.kept === null ? null : readKept(v.kept);
  const matches = list(v.matches, matchOf);
  if ((v.kept !== null && kept === null) || matches === null) return null;
  return {
    rating: v.rating,
    won: v.won,
    lost: v.lost,
    drawn: v.drawn,
    day: v.day,
    paid: v.paid,
    last: typeof v.last === "string" ? v.last : null,
    kept,
    matches,
  };
}

function bagOf(v: unknown): Bag | null {
  if (!isRecord(v)) return null;
  const { clay, glass, amber, sap, honey } = v;
  return whole(clay, 0) && whole(glass, 0) && whole(amber, 0) && whole(sap, 0) && whole(honey, 0)
    ? { clay, glass, amber, sap, honey }
    : null;
}

/**
 * A player's critters from the text Leaf stored; null for anything not of a version's shape. A state of version 1
 * was stored before matches: it reads with none fought and its party not yet kept, which its next command keeps. One
 * of version 1 or 2 was stored before forms were kept, and reads with none (the game fills them from its hollow), and
 * its walk with its party's xp at setting off worked out from what the walk has paid (`setOffFilled`).
 */
export function decodeState(text: string): State | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(raw) || raw.game !== GAME || (raw.v !== 1 && raw.v !== 2 && raw.v !== CRITTERS_VERSION)) return null;
  const battles = raw.v === 1 ? NO_BATTLES : battlesOf(raw.battles);
  const forms = raw.v === CRITTERS_VERSION ? formsOf(raw.forms) : {};
  const hollow = list(raw.hollow, critterOf);
  const party = list(raw.party, (n) => (whole(n, 1) ? n : null));
  const sightings = list(raw.sightings, sightingOf);
  const seen = list(raw.seen, (x) => (isName(x) ? x : null));
  const caught = list(raw.caught, (x) => (isName(x) ? x : null));
  const walk = raw.walk === null ? null : walkOf(raw.walk);
  const bag = bagOf(raw.bag);
  const { slipped } = raw;
  if (
    !hollow ||
    !party ||
    !sightings ||
    !seen ||
    !caught ||
    walk === undefined ||
    !bag ||
    !isRecord(slipped) ||
    !battles ||
    !forms
  )
    return null;
  if (raw.walk !== null && walk === null) return null;
  if (raw.v === CRITTERS_VERSION && walk !== null && walk.setOff === null) return null;
  if (!time(raw.clayAt) || !whole(raw.next, 1)) return null;
  const slips: Record<SpeciesId, number> = {};
  for (const [id, n] of Object.entries(slipped)) {
    if (!isName(id) || !whole(n, 1)) return null;
    slips[id] = n;
  }
  return {
    v: CRITTERS_VERSION,
    hollow,
    party,
    walk: walk && { ...walk, setOff: walk.setOff ?? setOffFilled(walk, hollow, party) },
    sightings,
    bag,
    clayAt: raw.clayAt,
    seen,
    caught,
    forms,
    slipped: slips,
    next: raw.next,
    battles,
  };
}

/** Critters, for Leaf's play service. */
export const CRITTERS = critters(SPECIES);

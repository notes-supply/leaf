import type { BattlesView, CrittersView, CritterView, Note, SightingView, WalkView } from "@sequoia-leaf/critters";
import {
  type Bag,
  FOR_SALE,
  type ForSale,
  ITEMS,
  type Jar,
  type Match,
  type Meeting,
  type Stood,
  type Stretch,
} from "@sequoia-leaf/critters/shapes.ts";
import { isRecord } from "@sequoia-leaf/kit/net.ts";

/** Leaf's view of a player's critters, and what a command is answered with, as this page holds them. */
export type PageView = CrittersView;
export type PageNote = Note;

const whole = (v: unknown, least = 0): v is number => typeof v === "number" && Number.isInteger(v) && v >= least;
const text = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => list.some((x) => x === v);

function listOf<T>(v: unknown, read: (x: unknown) => T | null): T[] | null {
  if (!Array.isArray(v)) return null;
  const out: T[] = [];
  for (const x of v) {
    const one = read(x);
    if (one === null) return null;
    out.push(one);
  }
  return out;
}
const wholes = (v: unknown): number[] | null => listOf(v, (n) => (whole(n, 1) ? n : null));
const names = (v: unknown): string[] | null => listOf(v, (s) => (text(s) ? s : null));

function critter(v: unknown): CritterView | null {
  if (!isRecord(v) || !whole(v.n, 1) || !text(v.species) || !text(v.form) || !whole(v.level, 1) || !whole(v.xp))
    return null;
  const { met, name, toNext } = v;
  if (typeof v.moonlit !== "boolean" || (toNext !== null && !whole(toNext))) return null;
  if (!isRecord(met) || !whole(met.at) || !text(met.place) || !text(met.by) || !whole(met.n, 1)) return null;
  if (name !== undefined && (!isRecord(name) || typeof name.text !== "string" || name.shownTo !== "owner")) return null;
  return {
    n: v.n,
    species: v.species,
    form: v.form,
    level: v.level,
    xp: v.xp,
    toNext,
    moonlit: v.moonlit,
    met: { at: met.at, place: met.place, by: met.by, n: met.n },
    ...(isRecord(name) && typeof name.text === "string" ? { name: { text: name.text, shownTo: "owner" } } : {}),
  };
}

function meeting(m: unknown): Meeting | null {
  if (!isRecord(m) || typeof m.won !== "boolean" || !whole(m.xp)) return null;
  const wild = listOf(m.wild, (w) =>
    isRecord(w) && text(w.species) && whole(w.level, 1) ? { species: w.species, level: w.level } : null,
  );
  if (wild === null || (m.sighting !== undefined && !whole(m.sighting, 1))) return null;
  return {
    wild,
    won: m.won,
    xp: m.xp,
    ...(whole(m.sighting, 1) ? { sighting: m.sighting } : {}),
    ...(m.sap === true ? { sap: true } : {}),
  };
}

function stretch(v: unknown): Stretch | null {
  if (!isRecord(v) || !whole(v.at) || (v.found !== undefined && !oneOf(ITEMS, v.found))) return null;
  const met = v.meeting === null ? null : meeting(v.meeting);
  if (v.meeting !== null && met === null) return null;
  return { at: v.at, ...(oneOf(ITEMS, v.found) ? { found: v.found } : {}), meeting: met };
}

const WHYS = ["done", "beaten", "called"] as const;
function homeOf(v: unknown): WalkView["home"] {
  return isRecord(v) && whole(v.at) && oneOf(WHYS, v.why) ? { at: v.at, why: v.why } : null;
}

function walk(v: unknown): WalkView | null {
  if (!isRecord(v) || !whole(v.n, 1) || !text(v.place) || !whole(v.from) || !whole(v.until)) return null;
  if (!whole(v.minutes, 1) || !whole(v.sap) || !whole(v.coins)) return null;
  const stretches = listOf(v.stretches, stretch);
  const home = v.home === null ? null : homeOf(v.home);
  const setOff = listOf(v.setOff, (o) => (isRecord(o) && whole(o.n, 1) && whole(o.xp) ? { n: o.n, xp: o.xp } : null));
  if (stretches === null || setOff === null || (v.home !== null && home === null)) return null;
  return {
    n: v.n,
    place: v.place,
    from: v.from,
    until: v.until,
    minutes: v.minutes,
    sap: v.sap,
    stretches,
    coins: v.coins,
    home,
    setOff,
  };
}

const share = (v: unknown): v is number => typeof v === "number" && v >= 0 && v <= 1;
function odds(v: unknown): SightingView["odds"] | null {
  if (!isRecord(v)) return null;
  const at = (jar: Jar): { plain: number; honey: number } | null => {
    const o = v[jar];
    return isRecord(o) && share(o.plain) && share(o.honey) ? { plain: o.plain, honey: o.honey } : null;
  };
  const [clay, glass, amber] = [at("clay"), at("glass"), at("amber")];
  return clay && glass && amber ? { clay, glass, amber } : null;
}

function sighting(v: unknown): SightingView | null {
  if (!isRecord(v) || !whole(v.n, 1) || !text(v.species) || typeof v.moonlit !== "boolean") return null;
  if (!whole(v.level, 1) || !whole(v.at) || !text(v.place) || !whole(v.throws)) return null;
  const chances = odds(v.odds);
  if (chances === null) return null;
  return {
    n: v.n,
    species: v.species,
    moonlit: v.moonlit,
    level: v.level,
    at: v.at,
    place: v.place,
    throws: v.throws,
    odds: chances,
  };
}

function bag(v: unknown): Bag | null {
  if (!isRecord(v)) return null;
  const { clay, glass, amber, sap, honey } = v;
  return whole(clay) && whole(glass) && whole(amber) && whole(sap) && whole(honey)
    ? { clay, glass, amber, sap, honey }
    : null;
}

const stood = (v: unknown): Stood | null =>
  isRecord(v) && text(v.species) && text(v.form) && whole(v.level, 1) && typeof v.moonlit === "boolean"
    ? { species: v.species, form: v.form, level: v.level, moonlit: v.moonlit }
    : null;

const KINDS = ["match", "spar"] as const;
const RESULTS = ["win", "loss", "draw"] as const;
const rated = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
function ratingOf(v: unknown): Match["rating"] | undefined {
  if (v === null) return null;
  return isRecord(v) && rated(v.was) && rated(v.now) && rated(v.theirs)
    ? { was: v.was, now: v.now, theirs: v.theirs }
    : undefined;
}

function match(v: unknown): Match | null {
  if (!isRecord(v) || !whole(v.at) || !oneOf(KINDS, v.kind) || !oneOf(RESULTS, v.result)) return null;
  const { with: met } = v;
  const ours = listOf(v.ours, stood);
  const theirs = listOf(v.theirs, stood);
  const rating = ratingOf(v.rating);
  if (!isRecord(met) || !text(met.id) || typeof met.name !== "string" || !ours || !theirs) return null;
  if (rating === undefined || !whole(v.level, 1) || !whole(v.xp) || !whole(v.seed)) return null;
  return {
    at: v.at,
    kind: v.kind,
    with: { id: met.id, name: met.name },
    ours,
    theirs,
    result: v.result,
    level: v.level,
    rating,
    xp: v.xp,
    seed: v.seed,
  };
}

function battles(v: unknown): BattlesView | null {
  if (!isRecord(v) || !rated(v.rating) || !whole(v.won) || !whole(v.lost) || !whole(v.drawn)) return null;
  const { paid, size } = v;
  const matches = listOf(v.matches, match);
  if ((size !== null && !whole(size, 1)) || !whole(v.level, 1) || !matches) return null;
  if (!isRecord(paid) || !whole(paid.left) || !whole(paid.most)) return null;
  return {
    rating: v.rating,
    won: v.won,
    lost: v.lost,
    drawn: v.drawn,
    size,
    level: v.level,
    paid: { left: paid.left, most: paid.most },
    matches,
  };
}

/** Leaf's view of a player's critters, read into the rules' own types; null for anything these rules could not have made. */
export function readView(v: unknown): PageView | null {
  if (!isRecord(v)) return null;
  const starters = names(v.starters);
  const hollow = listOf(v.hollow, critter);
  const party = wholes(v.party);
  const out = v.walk === null ? null : walk(v.walk);
  const sightings = listOf(v.sightings, sighting);
  const held = bag(v.bag);
  const seen = names(v.seen);
  const caught = names(v.caught);
  const forms = formsOf(v.forms);
  const fought = battles(v.battles);
  const { clay } = v;
  if (!starters || !hollow || !party || !sightings || !held || !seen || !caught || !forms || !fought) return null;
  if ((v.walk !== null && out === null) || !isRecord(clay) || !whole(clay.most)) return null;
  if (clay.next !== null && !whole(clay.next)) return null;
  return {
    starters,
    hollow,
    party,
    walk: out,
    sightings,
    bag: held,
    clay: { next: clay.next, most: clay.most },
    seen,
    caught,
    forms,
    battles: fought,
  };
}

/** The forms of each species ever held, by number from 1. */
function formsOf(v: unknown): Record<string, readonly number[]> | null {
  if (!isRecord(v)) return null;
  const out: Record<string, readonly number[]> = {};
  for (const [id, ns] of Object.entries(v)) {
    const forms = wholes(ns);
    if (forms === null) return null;
    out[id] = forms;
  }
  return out;
}

const forSale = (v: unknown): v is ForSale => oneOf(FOR_SALE, v);

function note(v: unknown): PageNote | null {
  if (!isRecord(v)) return null;
  switch (v.t) {
    case "started": {
      const c = critter(v.critter);
      return c && { t: "started", critter: c };
    }
    case "party": {
      const party = wholes(v.party);
      return party && { t: "party", party };
    }
    case "set_off":
    case "home": {
      const w = walk(v.walk);
      return w && { t: v.t, walk: w };
    }
    case "caught": {
      const c = critter(v.critter);
      return c && whole(v.sighting, 1) ? { t: "caught", sighting: v.sighting, critter: c } : null;
    }
    case "slipped":
      return whole(v.sighting, 1) && whole(v.throwsLeft)
        ? { t: "slipped", sighting: v.sighting, throwsLeft: v.throwsLeft }
        : null;
    case "left":
      return whole(v.sighting, 1) ? { t: "left", sighting: v.sighting } : null;
    case "named":
      return whole(v.n, 1) && (v.name === null || typeof v.name === "string")
        ? { t: "named", n: v.n, name: v.name }
        : null;
    case "freed":
      return whole(v.n, 1) ? { t: "freed", n: v.n } : null;
    case "bought":
      return forSale(v.item) && whole(v.count, 1) && whole(v.coins)
        ? { t: "bought", item: v.item, count: v.count, coins: v.coins }
        : null;
    case "matched": {
      const m = match(v.match);
      return m && { t: "matched", match: m };
    }
    default:
      return null;
  }
}

/** The notes a command gave. */
export const readNotes = (v: unknown): PageNote[] | null => listOf(v, note);

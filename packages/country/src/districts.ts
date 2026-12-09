/**
 * Where each thing lies in a home: its districts. A natural plot is for
 * one thing, with at most one lesser thing beside it, or for nothing to dig at all, and is then sold
 * for its room, its bank or its wood. Things go by the home's own shape and height (`suitOf`): ore and
 * stone on its high side, coal with them on open ground, clay, sand and tar on its low and wet side and by the water, resin in its
 * woods; and the rare things, salvage and star crystal, in one or two places far out. A thing's plots
 * lie together, each touching another of them where one can, so a home has a geography; a noise of the
 * site's own over each group of things tips the choice, so no two homes answer alike.
 *
 * What is wanted of each thing comes by zone: the plots that open at step 5 (rings 2 and 3) hold what
 * the guild land's rings 2 and 3 hold, but for star crystal, which no yard needs before the fourth
 * ring opens, and for the third ring's salvage: the second ring's salvage is enough to start tier 5
 * on, as The Old Workings is on the guild land; the rest lies far out, with all that the plots of step
 * 6 are owed (`rolesOf`).
 */
import { vnoise } from "@sequoia-leaf/core/plane.ts";

import type { First } from "./rings.ts";
import { type DepositName, noDeposits } from "./rule.ts";

/** What a natural plot is, as its role is chosen. */
export interface PlotFacts {
  readonly tiles: number;
  readonly ring: number;
  /** How high it lies among the site's natural plots, 0 the lowest to 1 the highest. */
  readonly high: number;
  /** How wet its ground is, 0 to 1; how much of it is wood, bare rock and marsh, 0 to 1. */
  readonly wet: number;
  readonly woods: number;
  readonly rock: number;
  readonly marsh: number;
  /** Whether it lies by water. */
  readonly bank: boolean;
  /** What lies in it before any bed: the seed's clay, stone and sand, a wood's drifts. */
  readonly has: Readonly<Record<DepositName, number>>;
  /** How many of its tiles a bed may still lie on: nothing but a drift on them, and no redwood or water. */
  readonly free: number;
  /** Its middle, in tiles of the box. */
  readonly x: number;
  readonly y: number;
  /** The natural plots it shares an edge with. */
  readonly touch: readonly number[];
}

/** What a plot is for: its main thing and its lesser one (either none), and how many tiles of each are still to be laid in it. */
export interface Role {
  main: DepositName | null;
  mainTiles: number;
  lesser: DepositName | null;
  lesserTiles: number;
  /** Deadfall laid in its wood beyond its main and lesser things, which any plot with wood may have. */
  woodTiles: number;
  /** Whether its main thing is only the seed's own, which another thing may take the place of (the seed's stays on the ground). */
  fromSeed: boolean;
}

/** Of a plot's tiles, its main thing at most, its lesser at most, and its main thing at most where nothing else could take what is wanted. */
const MAIN = 0.4;
const LESSER = 0.08;
export const FULL = 0.55;
/** How many times `FULL` a thing's own plots may hold, where no other plot can take what is wanted of it. */
const CROWDED = 1.3;
/** Tiles of a thing wanted, under which it goes as a lesser thing beside a fitting main one. */
const LEAST_MAIN = 36;
/** Tiles of the seed's clay, stone or sand in a plot that make it that thing's plot, and that make it its lesser. */
const SEEDS_MAIN = 24;
const SEEDS_LESSER = 6;
/** The order things are given plots in: the rare first, so they find the far places; deadfall, which woods give, last. */
const ORDER: readonly DepositName[] = [
  "salvage",
  "crystal",
  "ore",
  "stone",
  "coal",
  "tar",
  "clay",
  "sand",
  "resin",
  "deadfall",
];
/** The main things each thing goes beside as a lesser one. */
const BESIDE: Readonly<Record<DepositName, readonly DepositName[]>> = {
  deadfall: ["resin"],
  stone: ["ore", "salvage", "crystal", "coal"],
  ore: ["stone", "salvage"],
  clay: ["tar", "sand"],
  sand: ["clay"],
  resin: ["deadfall"],
  salvage: [],
  tar: ["clay"],
  crystal: [],
  coal: ["stone"],
};
/** The groups whose plots share a district, each tipped by a noise of its own. */
const GROUP: Readonly<Record<DepositName, number>> = {
  ore: 0,
  stone: 0,
  clay: 1,
  sand: 1,
  tar: 1,
  resin: 2,
  deadfall: 2,
  salvage: 3,
  crystal: 3,
  coal: 0,
};
/** How much better a plot suits a thing for touching a plot of it: so a thing's plots lie together. */
const BESIDE_OWN = 1.4;
/** The rare things. */
const RARE: ReadonlySet<DepositName> = new Set(["salvage", "crystal"]);

/**
 * How well a plot suits a thing by its land, before the site's noise: ore and stone up on the high
 * side and on bare rock, clay, sand and tar down on the low side, wet and by the water, resin and
 * deadfall in the woods; each well away from the other side. A plot the seed's own lies in suits it.
 */
function landSuit(d: DepositName, f: PlotFacts): number {
  const [low, open, bank, seed] = [1 - f.high, 1 - f.woods, f.bank ? 1 : 0, f.has[d] / f.tiles];
  const [hard, wet] = [2 * f.high + f.rock - (f.high < 0.4 ? 1 : 0), 2 * low - (f.high > 0.6 ? 1 : 0)];
  const by: Readonly<Record<DepositName, number>> = {
    ore: hard + 0.3 * open,
    stone: 0.9 * hard + 0.3 * open + 4 * seed,
    clay: wet + 0.6 * f.wet + 0.4 * bank + 4 * seed,
    sand: 0.9 * wet + 0.8 * bank + 0.2 * f.wet + 4 * seed,
    tar: wet + 0.8 * f.wet + f.marsh,
    resin: 2 * f.woods,
    deadfall: 2 * f.woods,
    salvage: 0.5 * open + 0.2 * f.high,
    crystal: 0.5 * open,
    coal: 0.6 * hard + 0.6 * open,
  };
  return by[d];
}

/** What a zone of plots is owed of each thing, and which of the site's plots are in it. */
export interface Zone {
  readonly plots: readonly number[];
  readonly owed: Readonly<Record<DepositName, number>>;
}

/**
 * Chooses plots' roles for what each zone is owed, beyond what lies in its plots already; with the
 * roles chosen before (`had`), it keeps them and adds to them. Gives the roles, each with the tiles of
 * its things still to be laid, and what each zone is still owed that no plot could take.
 */
export function rolesOf(
  facts: readonly PlotFacts[],
  zones: readonly Zone[],
  salt: number,
  had: readonly Role[] | null = null,
): { roles: Role[]; left: Record<DepositName, number>[] } {
  const roles: Role[] = facts.map((_, p) => ({
    main: had?.[p]?.main ?? null,
    mainTiles: 0,
    lesser: had?.[p]?.lesser ?? null,
    lesserTiles: 0,
    woodTiles: 0,
    fromSeed: had?.[p]?.fromSeed ?? false,
  }));
  if (had === null) facts.forEach((f, p) => seeded(f, roles[p]));
  const left = zones.map((zone) => {
    const owed = noDeposits();
    const chooser = new Chooser(facts, roles, zone.plots, salt);
    for (const d of ORDER) {
      let need = zone.owed[d] - zone.plots.reduce((sum, p) => sum + (facts[p]?.has[d] ?? 0), 0);
      for (let given = 1; need > 0 && given > 0; need -= given) given = chooser.give(d, need);
      owed[d] = Math.max(0, need);
    }
    return owed;
  });
  return { roles, left };
}

/** A plot the seed's clay, stone or sand lies in well is that thing's: its main where there is much, its lesser where some. */
function seeded(f: PlotFacts, role: Role | undefined): void {
  if (role === undefined) return;
  const most = (["clay", "stone", "sand"] as const).toSorted((a, b) => f.has[b] - f.has[a]);
  const [first, second] = most;
  if (first !== undefined && f.has[first] >= SEEDS_MAIN) [role.main, role.fromSeed] = [first, true];
  else if (first !== undefined && f.has[first] >= SEEDS_LESSER) role.lesser = first;
  if (role.main !== null && second !== undefined && f.has[second] >= SEEDS_LESSER) role.lesser = second;
}

/** Gives a zone's plots their roles, a thing at a time. */
class Chooser {
  readonly #facts: readonly PlotFacts[];
  readonly #roles: Role[];
  readonly #plots: readonly number[];
  readonly #salt: number;
  readonly #rings: readonly [number, number];

  constructor(facts: readonly PlotFacts[], roles: Role[], plots: readonly number[], salt: number) {
    [this.#facts, this.#roles, this.#plots, this.#salt] = [facts, roles, plots, salt];
    const rings = plots.map((p) => facts[p]?.ring ?? 0);
    this.#rings = [Math.min(...rings), Math.max(...rings)];
  }

  /** Whether a plot holds a thing, as its main or lesser one. */
  #holds(p: number, d: DepositName): boolean {
    const role = this.#roles[p];
    return role?.main === d || role?.lesser === d;
  }

  /** How well a plot suits a thing here: its land, the site's noise over the thing's group, beside its own kind, and far out for a rare thing. */
  #score(d: DepositName, p: number): number {
    const f = this.#facts[p];
    if (f === undefined) return -Infinity;
    const noise = vnoise(f.x / 70, f.y / 70, this.#salt + GROUP[d] * 101);
    const beside = f.touch.some((q) => this.#holds(q, d)) ? BESIDE_OWN : 0;
    const [near, far] = this.#rings;
    const out = RARE.has(d) && far > near ? (0.6 * (f.ring - near)) / (far - near) : 0;
    return landSuit(d, f) + 0.6 * noise + beside + out;
  }

  /** The best of some plots for a thing, or -1. */
  #best(d: DepositName, from: readonly number[]): number {
    let [best, top] = [-1, -Infinity];
    for (const p of from) {
      const s = this.#score(d, p);
      if (s > top) [best, top] = [p, s];
    }
    return best;
  }

  /** Where a rare thing may go next: beside a place it has in the zone, where it can; else anywhere in it. */
  #rareFrom(d: DepositName, from: readonly number[]): readonly number[] {
    const had = new Set(this.#plots.filter((p) => this.#holds(p, d)));
    if (!RARE.has(d) || had.size === 0) return from;
    const beside = from.filter((p) => this.#facts[p]?.touch.some((q) => had.has(q)));
    // Where no plot beside its place here can take it, it opens another.
    return beside.length > 0 ? beside : from;
  }

  /**
   * Gives a thing to one plot of the zone, of the tiles still wanted of it: as a lesser one beside a
   * main thing it goes with where little is wanted; else as the main thing of a plot that has none;
   * else as the lesser of any plot that has none; else more of it on a plot that has it, to `FULL`.
   * Gives how many tiles it gave, or 0 where no plot can take any.
   */
  give(d: DepositName, need: number): number {
    const roles = this.#roles;
    const tilesOf = (p: number): number => this.#facts[p]?.tiles ?? 0;
    // A rare thing grows on the plots it has here before it goes to another, so it stays in one place.
    const grown = RARE.has(d) ? this.#more(d, need, false) : 0;
    if (grown > 0) return grown;
    const lesserFree = this.#plots.filter((p) => roles[p]?.lesser === null && roles[p]?.main !== d);
    const asLesser = (from: readonly number[]): number => {
      const p = this.#best(d, from);
      const role = roles[p];
      if (role === undefined) return 0;
      const tiles = Math.min(need, Math.round(LESSER * tilesOf(p)));
      [role.lesser, role.lesserTiles] = [d, role.lesserTiles + tiles];
      return tiles;
    };
    if (need < LEAST_MAIN) {
      // A little more of a thing goes on its own plots first, so it stays in its place.
      const more = this.#more(d, need, false);
      if (more > 0) return more;
      const fitting = lesserFree.filter((p) => BESIDE[d].includes(roles[p]?.main ?? d));
      if (fitting.length > 0 && !RARE.has(d)) return asLesser(fitting);
    }
    const open = this.#plots.filter((p) => roles[p]?.main === null && roles[p]?.lesser !== d);
    const seededOnly = this.#plots.filter((p) => roles[p]?.fromSeed === true && roles[p]?.main !== d);
    const p = this.#best(d, this.#rareFrom(d, open.length > 0 ? open : seededOnly));
    const role = roles[p];
    if (role !== undefined) {
      const tiles = Math.min(need, Math.max(Math.min(need, LEAST_MAIN), Math.round(MAIN * tilesOf(p))));
      becomes(role, d);
      role.mainTiles += tiles;
      return tiles;
    }
    if (lesserFree.length > 0 && !RARE.has(d)) return asLesser(lesserFree);
    // Last, where every plot is taken (a hill home all the seed's stone), a thing's own plots crowded more.
    return this.#more(d, need) || this.#more(d, need, true, CROWDED);
  }

  /**
   * More of a thing on the plot that has it with the most room left: as its main thing to `FULL` of
   * its tiles (`crowded` times that, last of all), as its lesser to twice `LESSER`; and deadfall, last
   * (where `wood` says), in any plot's wood, or a drift of it on a tenth of a plot of open ground (a
   * fifth, crowded). How many tiles.
   */
  #more(d: DepositName, need: number, wood = true, crowded = 1): number {
    const room = (p: number): [number, "main" | "lesser" | "wood"] => {
      const [f, role] = [this.#facts[p], this.#roles[p]];
      if (f === undefined || role === undefined) return [0, "main"];
      const [most, as] = roomAs(d, f, role, wood, crowded);
      // Never more than it has tiles still free for: a plot the seed's stone covers takes no more.
      return [Math.min(most, f.free - role.mainTiles - role.lesserTiles - role.woodTiles), as];
    };
    const p = this.#plots.reduce((a, b) => (room(b)[0] > room(a)[0] ? b : a), this.#plots[0] ?? -1);
    const [left, as] = room(p);
    const [role, tiles] = [this.#roles[p], Math.min(need, left)];
    if (role === undefined || tiles <= 0) return 0;
    if (as === "main") role.mainTiles += tiles;
    else if (as === "lesser") role.lesserTiles += tiles;
    else role.woodTiles += tiles;
    return tiles;
  }
}

/** How a plot may take more of a thing, and how many tiles more at most for its share of the plot (`Chooser.#more`). */
function roomAs(
  d: DepositName,
  f: PlotFacts,
  role: Role,
  wood: boolean,
  crowded: number,
): [number, "main" | "lesser" | "wood"] {
  if (role.main === d) return [Math.round(FULL * crowded * f.tiles) - role.mainTiles - f.has[d], "main"];
  if (role.lesser === d) return [Math.round(2 * LESSER * f.tiles) - role.lesserTiles - f.has[d], "lesser"];
  // A drift of deadfall lies on open ground too, as on Long Meadow: a tenth of a plot, or more in its wood.
  const share = Math.max(crowded > 1 ? 0.2 : 0.1, 0.6 * f.woods);
  return d === "deadfall" && wood
    ? [Math.round(share * f.tiles) - role.woodTiles - f.has.deadfall, "wood"]
    : [0, "main"];
}

/** A plot's main thing becomes another: what the seed laid for it stays, as its lesser where it has none. */
function becomes(role: Role, d: DepositName): void {
  if (role.fromSeed && role.lesser === null) role.lesser = role.main;
  [role.main, role.fromSeed] = [d, false];
}

/** The roles a home's plots begin with: each plot the seed's clay, stone or sand lies in well is that thing's (`seeded`). */
export function seededRoles(facts: readonly PlotFacts[]): Role[] {
  const roles: Role[] = facts.map(() => ({
    main: null,
    mainTiles: 0,
    lesser: null,
    lesserTiles: 0,
    woodTiles: 0,
    fromSeed: false,
  }));
  facts.forEach((f, p) => seeded(f, roles[p]));
  return roles;
}

/** A plot that may be a thing's first place, and whether the thing would be its lesser one. */
export interface FirstPlace {
  readonly p: number;
  readonly lesser: boolean;
}

/**
 * The plots that may be a thing's first place, the best first (`FIRSTS`: the guild land's first ring
 * that holds it, and its cheapest plot that does): natural plots of that ring or nearer, opened no
 * later. First another thing's first place of that very ring with no lesser thing, which takes it as
 * its lesser, as The Old Workings holds both salvage and a seep of tar; then plots whose main thing is
 * none or only the seed's, the one whose price will be the least first (`prices`), so the first of a
 * thing comes no dearer than on the guild land (a plot of the third ring is dearer for its size than
 * Skyfall Edge, so a home's first star crystal is mostly in its second). None where the stamp holds
 * it, or a plot there holds enough of it already.
 */
export function firstPlaces(
  facts: readonly PlotFacts[],
  roles: readonly Role[],
  prices: readonly { readonly price: number; readonly step: number }[],
  stampRing: number,
  first: First,
  d: DepositName,
  firsts: ReadonlySet<number>,
): FirstPlace[] {
  // A plot's own step: a first ring's natural plots open at the steps of the guild plots they stand for (1 to 4).
  const near = facts.flatMap((f, p) => (f.ring <= first.ring && (prices[p]?.step ?? 0) <= first.step ? [p] : []));
  if (first.ring <= stampRing || near.some((p) => (facts[p]?.has[d] ?? 0) >= first.tiles)) return [];
  const ringOf = (p: number): number => (facts[p]?.ring === first.ring ? 0 : 1);
  const beside = near.filter(
    (p) => firsts.has(p) && ringOf(p) === 0 && roles[p]?.lesser === null && roles[p]?.main !== d,
  );
  const free = (p: number): number => (roles[p]?.main === null ? 0 : roles[p]?.fromSeed === true ? 1 : 2);
  const own = near
    .filter((p) => free(p) < 2)
    .toSorted((a, b) => free(a) - free(b) || (prices[a]?.price ?? 0) - (prices[b]?.price ?? 0) || a - b);
  return [
    ...beside
      .toSorted((a, b) => (prices[a]?.price ?? 0) - (prices[b]?.price ?? 0) || a - b)
      .map((p) => ({ p, lesser: !RARE.has(d) })),
    ...own.map((p) => ({ p, lesser: false })),
  ].filter((place) => place.lesser || !firsts.has(place.p));
}

/** Makes a plot a thing's first place, as its main thing or its lesser, with `tiles` of it still to lay. */
export function makeFirst(role: Role, d: DepositName, tiles: number, lesser = false): void {
  if (lesser) {
    [role.lesser, role.lesserTiles] = [d, tiles];
    return;
  }
  becomes(role, d);
  role.mainTiles = tiles;
}

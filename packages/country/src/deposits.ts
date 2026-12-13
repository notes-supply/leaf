/**
 * What lies in a site's natural plots. The seed's clay, stone
 * and sand stay where they lie. A redwood stands for each `PER_REDWOOD` tiles of wood on a plot, in
 * its deepest wood, and a wood's floor is deadfall in drifts (`DRIFT`). Then each plot is given its
 * role (`districts.ts`): first each thing's first place, no further out, no later and no less than on
 * the guild land (`FIRSTS`); then one main thing, at most one lesser, or nothing, by the home's districts, for
 * what the rings it lies in are owed: each ring the rule's share of what the guild land's ring of that
 * number holds, and a ring past the guild land's last as much for its size as that last ring.
 *
 * A plot's main thing is laid in one to three large beds (`BED_MOST` tiles each at most), its lesser
 * in one, round the tiles of the plot that suit each best (`suiting`: ore and stone high, sand and
 * clay by water and low, tar low and wet, resin in woods), clear of every other thing but a wood's
 * drifts, which a bed may lie over. What no plot had room for is given round again, to the plots that
 * have that thing and then to any (`ROUNDS`), zone by zone and then over the whole home, so each zone
 * holds what it is owed where it can, and the home holds what it is owed of each thing.
 */
import { hash, vnoise } from "@sequoia-leaf/core/plane.ts";
import { item, NONE, REACH, squared } from "@sequoia-leaf/factory";

import { firstPlaces, makeFirst, type PlotFacts, type Role, rolesOf, seededRoles, type Zone } from "./districts.ts";
import { SEED, type SiteGround, treesAround } from "./ground.ts";
import { besideOf } from "./grow.ts";
import { FIRSTS, GUILD_RINGS, LAST_RING, pricesOf } from "./rings.ts";
import { type DepositName, DEPOSITS, noDeposits, Refusal, type SiteRule } from "./rule.ts";

/** How much of a wood's floor is deadfall: where its noise, a few tiles across, is over this. */
const DRIFT = 0.64;
/** Tiles of wood a plot has for each redwood on it. */
export const PER_REDWOOD = 125;
/** The most tiles of one bed, and the most beds of a plot's main thing. */
const BED_MOST = 48;
const BEDS_MOST = 3;
/** Times what is owed is given round, at most: zone by zone, then over the whole home. */
const ROUNDS = 6;
/** The last ring of the zone that opens at step 5 (the guild land's second and third rings). */
const NEAR_LAST = 3;

/**
 * What a new yard's first ring is given before anything else is laid (`first.ts`): redwoods on plots till they stand
 * `least`, in order; then beds of `tiles` of a thing on a plot, every tile no further than `far` (squared) from the
 * depot. So its first places are where the rule puts them, by construction.
 */
export interface FirstRing {
  readonly redwoods: readonly {
    readonly plots: readonly number[];
    readonly least: number;
    readonly last?: ReadonlySet<number>;
  }[];
  /**
   * Each tile's belt distance from the depot over tiles a piece may stand on (no stream, no redwood) of the yard plot and
   * these natural plots, -1 where a belt does not reach; asked once the redwoods stand.
   */
  readonly steps: (plots: readonly number[]) => Int32Array;
  /**
   * At least `sided` tiles of each lie by belt over the yard plot and `sidePlots`, the nearest the depot, their belt
   * distances summed no more than `sidedSteps`, laid first; the rest anywhere on the plots no further than `far`
   * (squared) from the depot.
   */
  readonly beds: readonly {
    readonly d: DepositName;
    /** The plots it lies on, as much as the first has room for, the rest on the next. */
    readonly plots: readonly number[];
    readonly tiles: number;
    readonly far: number;
    readonly sidePlots: readonly number[];
    /** The plots its tiles by the yard may lie on: its own, or for one the guild's way takes with others, those. */
    readonly nearPlots: readonly number[];
    readonly sided: number;
    readonly sidedSteps: number;
  }[];
}

/** A site's natural plots as deposits are laid in them: each tile's plot (-1 for none), and each plot's ring. */
export interface Plotting {
  readonly of: Int32Array;
  readonly rings: readonly number[];
}

/** The land's arrays deposits are laid in. */
export interface Ground {
  readonly deposit: Uint8Array;
  readonly trunk: Uint8Array;
  readonly water: Uint8Array;
}

/** What a natural plot has had laid in it: how many tiles and beds of each thing, and how many redwoods; and its role. */
export interface Laid {
  readonly tiles: Record<DepositName, number>;
  readonly beds: Record<DepositName, number>;
  redwoods: number;
  main: DepositName | null;
  lesser: DepositName | null;
}

/** The deposit numbers of the nine things, in `DEPOSITS`' order. */
const NUMBER = DEPOSITS.map(item);

/** Steps from each tile to the nearest water, at most `most`. */
function toWater(water: Uint8Array, w: number, h: number, most: number): Uint8Array {
  const steps = new Uint8Array(w * h).fill(most);
  const todo: number[] = [];
  water.forEach((v, i) => {
    if (v !== 1) return;
    steps[i] = 0;
    todo.push(i);
  });
  const near = new Int32Array(4);
  for (let k = 0; k < todo.length; k++) {
    const t = todo[k] ?? 0;
    for (const j of besideOf(t, w, h, near))
      if (j >= 0 && (steps[j] ?? 0) > (steps[t] ?? 0) + 1) {
        steps[j] = (steps[t] ?? 0) + 1;
        todo.push(j);
      }
  }
  return steps;
}

/** How well each tile suits each thing, by the land under it: worked out once for every tile of the outline, and read by the thing's place in `DEPOSITS` and the tile. */
function suiting(g: SiteGround, water: Uint8Array, salt: number): (d: number, i: number) => number {
  const wood = treesAround(g, 3);
  const steps = toWater(water, g.w, g.h, 24);
  const n = g.w * g.h;
  const table = new Float32Array(DEPOSITS.length * n);
  for (let i = 0; i < n; i++) {
    if (g.inside[i] !== 1) continue;
    const [x, y] = [i % g.w, Math.floor(i / g.w)];
    const [hi, wet, woods] = [(g.high[i] ?? 0) / 255, (g.wet[i] ?? 0) / 3, (wood[i] ?? 0) / 49];
    const [lo, open, bank] = [1 - hi, 1 - woods, 1 - (steps[i] ?? 0) / 24];
    const [rock, marsh] = [g.ground[i] === SEED.rock ? 1 : 0, g.ground[i] === SEED.marsh ? 1 : 0];
    [
      woods,
      0.6 * hi + 0.6 * rock + 0.2 * open,
      0.7 * hi + 0.5 * rock + 0.3 * open,
      0.6 * bank + 0.4 * wet + 0.3 * lo + 0.2 * open,
      0.7 * bank + 0.3 * lo + 0.3 * open,
      0.8 * woods + 0.2 * hi * woods,
      0.5 * open + 0.3 * hi,
      0.5 * wet + 0.6 * marsh + 0.5 * lo + 0.1 * woods,
      0.5 * open + 0.2 * hi,
      0.5 * hi + 0.6 * open + 0.2 * rock,
    ].forEach((v, d) => (table[d * n + i] = v + 0.15 * vnoise(x / 12, y / 12, salt + d * 7919)));
  }
  return (d, i) => table[d * n + i] ?? 0;
}

/** What lays a site's deposits, and what it has laid. */
class Laying {
  readonly #g: SiteGround;
  readonly #of: Int32Array;
  readonly #on: Ground;
  /** 1 on a wood's drift of deadfall, which a bed may lie over. */
  readonly #drift: Uint8Array;
  readonly laid: Laid[];
  readonly tiles: number[][];

  constructor(g: SiteGround, of: Int32Array, on: Ground, count: number) {
    [this.#g, this.#of, this.#on] = [g, of, on];
    this.#drift = new Uint8Array(g.w * g.h);
    this.laid = Array.from({ length: count }, () => ({
      tiles: noDeposits(),
      beds: noDeposits(),
      redwoods: 0,
      main: null,
      lesser: null,
    }));
    this.tiles = Array.from({ length: count }, () => []);
    of.forEach((p, i) => {
      if (p >= 0) this.tiles[p]?.push(i);
    });
  }

  /** Lays one tile of a thing, counted to its plot; over a drift, the drift's tile is no more. */
  put(i: number, d: DepositName, drift = false): void {
    const laid = this.laid[this.#of[i] ?? -1];
    if (laid === undefined) return;
    if (this.#drift[i] === 1) laid.tiles.deadfall--;
    this.#on.deposit[i] = NUMBER[DEPOSITS.indexOf(d)] ?? NONE;
    this.#drift[i] = drift ? 1 : 0;
    laid.tiles[d]++;
  }

  /**
   * Whether a tile of a plot is free for a bed of a thing (for a redwood, none): no other thing lies on
   * it or on any tile round it, of any plot, but a wood's drift; and no redwood or water is there.
   */
  roomAt(i: number, p: number, d: DepositName | null = null): boolean {
    const g = this.#g;
    const [x, y] = [i % g.w, Math.floor(i / g.w)];
    if (this.#of[i] !== p || x === 0 || y === 0 || x === g.w - 1 || y === g.h - 1) return false;
    const own = d === null ? -1 : (NUMBER[DEPOSITS.indexOf(d)] ?? -1);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) if (this.#taken(i + dy * g.w + dx, own)) return false;
    return this.#on.deposit[i] === NONE || this.#drift[i] === 1;
  }

  /** How many of a plot's tiles are free for a bed (`#freeAt`). */
  freeIn(p: number): number {
    return (this.tiles[p] ?? []).reduce((n, i) => n + (this.#freeAt(i) ? 1 : 0), 0);
  }

  /** Whether a tile itself is free for a bed: nothing but a drift lies on it, and no redwood or water is there. */
  #freeAt(i: number): boolean {
    return (this.#on.deposit[i] === NONE || this.#drift[i] === 1) && this.#on.trunk[i] === 0 && this.#on.water[i] === 0;
  }

  /** Whether a tile has a redwood, water, or a thing other than `own` lying on it that is not a wood's drift. */
  #taken(j: number, own: number): boolean {
    const on = this.#on;
    const lies = on.deposit[j] !== NONE && on.deposit[j] !== own && this.#drift[j] === 0;
    return lies || on.trunk[j] === 1 || on.water[j] === 1;
  }

  /**
   * The seed's clay, stone and sand where they lie and nothing lies yet (an outpost's house's beds, `layHouse`); then each
   * plot's redwoods; then a wood's drifts. With `own` false (`SiteRule.ground`), the redwoods alone.
   */
  ground(salt: number, own = true): void {
    const [g, on] = [this.#g, this.#on];
    const stays: Readonly<Record<number, DepositName>> = {
      [SEED.clay]: "clay",
      [SEED.stone]: "stone",
      [SEED.sand]: "sand",
    };
    // Nothing lies under the stream carried on over the site's ground: it could never be gathered.
    const dry = this.tiles.map((tiles) => tiles.filter((i) => on.water[i] !== 1));
    for (const tiles of own ? dry : [])
      for (const i of tiles) {
        const d = stays[g.ground[i] ?? 0];
        if (d !== undefined && on.deposit[i] === NONE) this.put(i, d);
      }
    this.tiles.forEach((tiles, p) => this.#redwoods(tiles, p, salt));
    for (const tiles of own ? dry : [])
      for (const i of tiles) {
        const drifted = vnoise((i % g.w) / 3, Math.floor(i / g.w) / 3, salt) > DRIFT;
        if (g.ground[i] === SEED.trees && drifted && on.deposit[i] === NONE && on.trunk[i] === 0)
          this.put(i, "deadfall", true);
      }
  }

  /**
   * Redwoods on these plots till they stand `least` (a new yard's first ring, `first.ts`): each two tiles by two where
   * the wood is deepest, else where a grove's noise is highest, so a few stand together on open ground.
   */
  moreRedwoods(plots: readonly number[], least: number, salt: number, last: ReadonlySet<number> = new Set()): number {
    const [g, on] = [this.#g, this.#on];
    const standing = (): number => plots.reduce((n, p) => n + (this.laid[p]?.redwoods ?? 0), 0);
    const wood = treesAround(g, 3);
    const grove = (i: number): number => (wood[i] ?? 0) / 49 + vnoise((i % g.w) / 9, Math.floor(i / g.w) / 9, salt);
    const four = (i: number): number[] => [i, i + 1, i + g.w, i + g.w + 1];
    const tiles = plots.flatMap((p) => (this.tiles[p] ?? []).map((i) => ({ i, p })));
    // Plots in `last` (a new yard's role plots, whose room is the guild plots') take one only where no other has room.
    const later = (p: number): number => (last.has(p) ? 1 : 0);
    for (const { i, p } of tiles.toSorted((a, b) => later(a.p) - later(b.p) || grove(b.i) - grove(a.i) || a.i - b.i)) {
      if (standing() >= least) break;
      if (i % g.w === g.w - 1 || !four(i).every((j) => this.roomAt(j, p))) continue;
      for (const j of four(i)) on.trunk[j] = 1;
      const laid = this.laid[p];
      if (laid) laid.redwoods++;
    }
    return standing();
  }

  /** A plot's redwoods, one for each `PER_REDWOOD` tiles of wood on it: each two tiles by two, on wood, in the deepest wood that has room, apart from every other. */
  #redwoods(tiles: readonly number[], p: number, salt: number): void {
    const [g, on, laid] = [this.#g, this.#on, this.laid[p]];
    const wood = tiles.filter((i) => g.ground[i] === SEED.trees);
    let left = Math.floor(wood.length / PER_REDWOOD);
    const four = (i: number): number[] => [i, i + 1, i + g.w, i + g.w + 1];
    const deep = (i: number): number => four(i).filter((j) => g.ground[j] === SEED.trees).length + hash(i, p, salt);
    for (const i of wood.toSorted((a, b) => deep(b) - deep(a) || a - b)) {
      if (left === 0 || laid === undefined) break;
      if (i % g.w === g.w - 1 || !four(i).every((j) => this.roomAt(j, p))) continue;
      for (const j of four(i)) on.trunk[j] = 1;
      laid.redwoods++;
      left--;
    }
  }

  /**
   * Lays `tiles` tiles of a thing in a plot: one bed for a lesser thing, one to `BEDS_MOST` for a main
   * one, each round the tile of the plot that suits it best, apart from the plot's other beds of it.
   * Gives how many tiles of the thing it added: fewer where the plot has no room for more.
   */
  layIn(
    p: number,
    d: DepositName,
    tiles: number,
    main: boolean,
    suit: (d: number, i: number) => number,
    salt: number,
    only: (i: number) => boolean = () => true,
  ): number {
    const k = DEPOSITS.indexOf(d);
    const beds = main ? Math.min(BEDS_MOST, Math.max(1, Math.ceil(tiles / BED_MOST))) : 1;
    let laid = 0;
    for (let b = 0; b < beds && laid < tiles; b++) {
      const size = Math.ceil((tiles - laid) / (beds - b));
      laid += this.#bed(p, d, size, (i) => suit(k, i), salt + b, false, only);
    }
    // A plot with no room for a bed clear of other things (a hill home's stone everywhere) takes it against them.
    if (laid < tiles) laid += this.#bed(p, d, tiles - laid, (i) => suit(k, i), salt + beds, true, only);
    return laid;
  }

  /** Lays `tiles` more of a thing on a plot's free tiles that `only` allows, a tile at a time, the nearest those of it laid first: how many. */
  fill(p: number, d: DepositName, tiles: number, only: (i: number) => boolean): number {
    const w = this.#g.w;
    const own = NUMBER[DEPOSITS.indexOf(d)];
    let laid = 0;
    while (laid < tiles) {
      const free = (this.tiles[p] ?? []).filter((i) => only(i) && this.#freeAt(i));
      const ours = (this.tiles[p] ?? []).filter((i) => this.#on.deposit[i] === own);
      const near = (i: number): number =>
        Math.min(...ours.map((j) => ((i % w) - (j % w)) ** 2 + (Math.floor(i / w) - Math.floor(j / w)) ** 2));
      const next = free.toSorted((a, b) => near(a) - near(b) || a - b)[0];
      if (next === undefined) break;
      this.put(next, d);
      laid++;
    }
    return laid;
  }

  /**
   * Lays `tiles` of a thing on these plots' free tiles nearest the depot by belt (`steps`, -1 where a belt does not
   * reach). Gives how many it laid, and their belt distances summed.
   */
  nearest(plots: readonly number[], d: DepositName, tiles: number, steps: (i: number) => number): [number, number] {
    // What of the thing lies there already counts, where it is among the nearest; only the rest is laid.
    const own = NUMBER[DEPOSITS.indexOf(d)];
    const has = (i: number): boolean => this.#on.deposit[i] === own && this.#drift[i] === 0;
    const near = plots
      .flatMap((p) => (this.tiles[p] ?? []).filter((i) => steps(i) >= 0 && (has(i) || this.#freeAt(i))))
      .toSorted((a, b) => steps(a) - steps(b) || a - b)
      .slice(0, tiles);
    for (const i of near) if (!has(i)) this.put(i, d);
    return [near.length, near.reduce((a, i) => a + steps(i), 0)];
  }

  /** One bed of a thing of `size` tiles in a plot, round its best tile with room all round, apart from its other beds of it: how many tiles. */
  #bed(
    p: number,
    d: DepositName,
    size: number,
    suit: (i: number) => number,
    salt: number,
    tight: boolean,
    only: (i: number) => boolean,
  ): number {
    const w = this.#g.w;
    const room = new Set(
      (this.tiles[p] ?? []).filter((i) => only(i) && (tight ? this.#freeAt(i) : this.roomAt(i, p, d))),
    );
    const own = NUMBER[DEPOSITS.indexOf(d)];
    const apart = (i: number): boolean => {
      for (let dy = -4; dy <= 4; dy++)
        for (let dx = -4; dx <= 4; dx++)
          if (this.#on.deposit[i + dy * w + dx] === own && this.#drift[i + dy * w + dx] === 0) return false;
      return true;
    };
    const ring = [-2 * w - 2, -2 * w + 2, 2 * w - 2, 2 * w + 2, -2 * w, 2 * w, -2, 2];
    const centres = [...room].filter((i) => ring.every((r) => room.has(i + r)));
    const spaced = centres.filter(apart);
    const from = spaced.length > 0 ? spaced : centres.length > 0 ? centres : [...room];
    if (from.length === 0) return 0;
    const centre = from.reduce((best, i) => (suit(i) > suit(best) ? i : best), from[0] ?? 0);
    const tiles = blob(w, this.#g.h, centre, size, room, salt);
    const laid = this.laid[p];
    const before = laid?.tiles[d] ?? 0;
    for (const i of tiles) this.put(i, d);
    if (laid) laid.beds[d]++;
    // What the bed adds: a tile of it over a drift of the same thing was that thing already.
    return (laid?.tiles[d] ?? 0) - before;
  }
}

/** What each natural plot is, as its role is chosen: its tiles, ring, height among the plots, wet, wood, rock and marsh, bank, what lies in it, middle and neighbours. */
function factsOf(g: SiteGround, plots: Plotting, laying: Laying, water: Uint8Array): PlotFacts[] {
  const count = plots.rings.length;
  const touch = Array.from({ length: count }, () => new Set<number>());
  const near = new Int32Array(4);
  const sums = laying.tiles.map((tiles, p) => {
    const s = { high: 0, wet: 0, woods: 0, rock: 0, marsh: 0, bank: false, x: 0, y: 0 };
    for (const i of tiles) {
      [s.high, s.wet, s.x, s.y] = [
        s.high + (g.high[i] ?? 0),
        s.wet + (g.wet[i] ?? 0) / 3,
        s.x + (i % g.w),
        s.y + Math.floor(i / g.w),
      ];
      const ground = g.ground[i];
      [s.woods, s.rock, s.marsh] = [
        s.woods + (ground === SEED.trees ? 1 : 0),
        s.rock + (ground === SEED.rock ? 1 : 0),
        s.marsh + (ground === SEED.marsh ? 1 : 0),
      ];
      for (const j of besideOf(i, g.w, g.h, near)) {
        const q = j < 0 ? -1 : (plots.of[j] ?? -1);
        if (q >= 0 && q !== p) touch[p]?.add(q);
        s.bank ||= j >= 0 && water[j] === 1;
      }
    }
    return s;
  });
  const n = (p: number): number => Math.max(1, laying.tiles[p]?.length ?? 1);
  const rank = sums
    .map((_, p) => p)
    .toSorted((a, b) => (sums[a]?.high ?? 0) / n(a) - (sums[b]?.high ?? 0) / n(b) || a - b);
  const high = new Float64Array(count);
  rank.forEach((p, k) => (high[p] = count > 1 ? k / (count - 1) : 0.5));
  return sums.map((s, p): PlotFacts => ({
    tiles: n(p),
    ring: plots.rings[p] ?? 0,
    high: high[p] ?? 0,
    wet: s.wet / n(p),
    woods: s.woods / n(p),
    rock: s.rock / n(p),
    marsh: s.marsh / n(p),
    bank: s.bank,
    has: { ...(laying.laid[p]?.tiles ?? noDeposits()) },
    free: laying.freeIn(p),
    x: s.x / n(p),
    y: s.y / n(p),
    touch: [...(touch[p] ?? [])].toSorted((a, b) => a - b),
  }));
}

/**
 * The zones of a site's natural plots and what each is owed of each thing (`Zone`): the plots that
 * open at step 5 (to ring `NEAR_LAST`), and the rest. Star crystal and the third ring's salvage go to
 * the far zone, where there is one; a zone with no plots gives what it is owed to the other.
 */
function zonesOf(
  plots: Plotting,
  tiles: readonly (readonly number[])[],
  rule: Pick<SiteRule, "deposits" | "farOff">,
  held: ReadonlyMap<number, Held>,
): Zone[] {
  const share = rule.deposits;
  const [near, far] = [noDeposits(), noDeposits()];
  const members: [number[], number[]] = [[], []];
  plots.rings.forEach((ring, p) => members[ring <= NEAR_LAST ? 0 : 1].push(p));
  for (const ring of new Set(plots.rings)) {
    const size = plots.rings.reduce((sum, r, p) => sum + (r === ring ? (tiles[p]?.length ?? 0) : 0), 0);
    for (const d of DEPOSITS)
      (ring > NEAR_LAST || (rule.farOff && farOff(ring, d)) ? far : near)[d] += Math.ceil(
        share[d] * quota(ring, d, size, held.get(ring)),
      );
  }
  // A zone with no plots gives what it is owed to the other.
  const [onlyNear, onlyFar] = [members[1].length === 0, members[0].length === 0];
  for (const d of DEPOSITS) {
    if (onlyNear) [near[d], far[d]] = [near[d] + far[d], 0];
    if (onlyFar) [far[d], near[d]] = [near[d] + far[d], 0];
  }
  return [
    { plots: members[0], owed: near },
    { plots: members[1], owed: far },
  ];
}

/** Whether what a ring is owed of a thing lies far out for a home (`SiteRule.farOff`): all star crystal, and the last near ring's salvage. */
const farOff = (ring: number, d: DepositName): boolean => d === "crystal" || (d === "salvage" && ring === NEAR_LAST);

/**
 * Lays what lies in a site's natural plots into the land's arrays (`Ground`), by the rule's share of
 * the guild land's rings (`share`), and gives what each plot has had laid in it and its role.
 */
export function layDeposits(
  g: SiteGround,
  plots: Plotting,
  on: Ground,
  rule: Pick<SiteRule, "deposits" | "firsts" | "farOff" | "ground">,
  salt: number,
  depot: readonly [number, number],
  first: FirstRing | null = null,
  steps: readonly number[] | null = null,
  held: ReadonlyMap<number, Held> = new Map(),
): Laid[] {
  const laying = new Laying(g, plots.of, on, plots.rings.length);
  const suit = suiting(g, on.water, salt);
  // The seed's ground first; but a new yard's first ring's beds by the yard before it, as an outpost's house's are
  // (`layHouse`), so a hill site's stone everywhere never leaves them no room.
  if (first === null) laying.ground(salt, rule.ground);
  if (first !== null) {
    // Each bed's tiles on the yard's side first, then the rest of each anywhere within its reach.
    const near =
      (b: FirstRing["beds"][number]) =>
      (i: number): boolean =>
        ((i % g.w) - depot[0]) ** 2 + (Math.floor(i / g.w) - depot[1]) ** 2 <= b.far;
    const lay = (b: FirstRing["beds"][number], k: number, tiles: number, only: (i: number) => boolean): number => {
      let laid = 0;
      for (const p of b.plots) {
        if (laid < tiles) laid += laying.layIn(p, b.d, tiles - laid, true, suit, salt + k, only);
        if (laid < tiles) laid += laying.fill(p, b.d, tiles - laid, only);
      }
      return laid;
    };
    // Each bed's tiles by the yard: the free tiles nearest the depot by belt, no further all told than the guild's.
    // The tightest first (the fewest belt steps a tile), so a loose bed never takes the tiles a tight one needs.
    const tight = (k: number): number => {
      const b = first.beds[k];
      return b === undefined ? 0 : b.sidedSteps / Math.max(1, b.sided);
    };
    const order = first.beds.map((_, k) => k).toSorted((a, c) => tight(a) - tight(c) || a - c);
    const sided: number[] = [];
    for (const k of order) {
      const b = first.beds[k];
      if (b === undefined) continue;
      const belt = first.steps(b.sidePlots);
      const [laid, belts] = laying.nearest(b.nearPlots, b.d, b.sided, (i) => belt[i] ?? -1);
      // Too few tiles by the yard, or too far by belt: a belt sum over fewer tiles says nothing.
      if (laid < b.sided)
        throw new Refusal(`The first ring's ${b.d} has room for ${laid} tiles by your yard, not ${b.sided}.`);
      if (belts > b.sidedSteps) throw new Refusal(`The first ring's ${b.d} lies too far from the depot by belt.`);
      sided[k] = laid;
    }
    // Then the rest of each bed within its reach, the role plots' redwoods (clear of the beds: a redwood stands apart
    // from what lies round it), the seed's clay, stone and sand round them with the redwoods its woods hold and their
    // drifts, and the ring's other redwoods.
    // The role plots' own redwoods before the seed's ground too (`last` marks the rest, laid after it).
    const plant = (r: FirstRing["redwoods"][number]): void => {
      if (laying.moreRedwoods(r.plots, r.least, salt, r.last) < r.least)
        throw new Refusal(`The first ring has room for fewer than ${r.least} redwoods.`);
    };
    first.beds.forEach((b, k) => {
      const laid = (sided[k] ?? 0) + lay(b, k + 7, b.tiles - (sided[k] ?? 0), near(b));
      if (laid < b.tiles) throw new Refusal(`The first ring has room for ${laid} tiles of ${b.d}, not ${b.tiles}.`);
    });
    for (const r of first.redwoods) if (r.last === undefined) plant(r);
    laying.ground(salt, rule.ground);
    for (const r of first.redwoods) if (r.last !== undefined) plant(r);
  }
  const zones = zonesOf(plots, laying.tiles, rule, held);
  // First, each thing's first place, no further out and no later than on the guild land, on the plot that will cost least.
  const facts = factsOf(g, plots, laying, on.water);
  const far = (f: PlotFacts): number => (f.x - depot[0]) ** 2 + (f.y - depot[1]) ** 2;
  // The steps the land will have, where its maker gives them; else by ring and place alone.
  const prices = pricesOf(facts.map((f) => ({ ring: f.ring, tiles: f.tiles, far: far(f), holds: new Set() }))).map(
    (c, p) => ({ price: c.price, step: steps?.[p] ?? c.step }),
  );
  let roles = seededRoles(facts);
  const stampRing = Math.min(...plots.rings) - 1;
  // The things that first lie nearest first, so star crystal, which may lie a ring further, leaves the second ring to salvage and tar.
  const firsts = new Set<number>();
  // The rule's things each have a first place (`SiteRule.firsts`): a home every thing, an outpost its town's two.
  for (const d of rule.firsts.toSorted((a, b) => FIRSTS[a].ring - FIRSTS[b].ring)) {
    const now = factsOf(g, plots, laying, on.water);
    const at = { ...FIRSTS[d], tiles: FIRSTS[d].tiles * rule.deposits[d] };
    for (const { p, lesser } of firstPlaces(now, roles, prices, stampRing, at, d, firsts)) {
      const role = roles[p];
      if (role === undefined) continue;
      makeFirst(role, d, at.tiles, lesser);
      layRoles(laying, roles, suit, salt);
      // Laid whole, it is the first place; where the plot had no room for all of it, the next plot is tried.
      if ((laying.laid[p]?.tiles[d] ?? 0) < at.tiles) continue;
      firsts.add(p);
      break;
    }
  }
  // Then each zone for what it is owed, round after round, while any of it is laid; then the whole home for what is left.
  for (const by of [zones, [everywhere(zones)]])
    for (let round = 0, laid = 1; round < ROUNDS && laid > 0; round++) {
      roles = rolesOf(factsOf(g, plots, laying, on.water), by, salt, roles).roles;
      laid = layRoles(laying, roles, suit, salt);
    }
  roles.forEach((role, p) => {
    const own = laying.laid[p];
    if (own) [own.main, own.lesser] = [role.main, role.lesser];
  });
  return laying.laid;
}

/** The square of the house's power reach in whole tiles, as the factory's power reads a depot's (`REACH.depot`). */
const HOUSE_REACH = squared(REACH.depot);
/** Tiles from the house's middle kept clear of everything, each way: its nine tiles and the ring round them, where belts reach it. */
const HOUSE_CLEAR = 2;

/**
 * Lays an outpost's house's plot, never on the house or the ring round it
 * (`HOUSE_CLEAR`, from its middle `at`): first each of the rule's things (`firsts`, its town's two) a
 * bed `house.side` tiles by `house.side`, wholly within the house's power (`HOUSE_REACH`), where its
 * tiles suit the thing best (`bedBy`); then the seed's clay, stone and sand round them, redwoods and
 * drifts, as any plot takes them. Its tiles are `of`'s 0, -1 elsewhere. Gives the tiles of each thing
 * laid by the house.
 */
export function layHouse(
  g: SiteGround,
  of: Int32Array,
  on: Ground,
  rule: Pick<SiteRule, "firsts" | "house" | "ground">,
  salt: number,
  at: readonly [number, number],
): Record<DepositName, number> {
  const off = (i: number): [number, number] => [(i % g.w) - at[0], Math.floor(i / g.w) - at[1]];
  const plot = Int32Array.from(of, (p, i) => {
    const [dx, dy] = off(i);
    return p === 0 && Math.max(Math.abs(dx), Math.abs(dy)) > HOUSE_CLEAR ? 0 : -1;
  });
  const laying = new Laying(g, plot, on, 1);
  const suit = suiting(g, on.water, salt);
  const laid = noDeposits();
  // On the house's plot, within its power, dry and with nothing on it; apart, with nothing beside it either, so its two beds do not touch.
  const room = (i: number): boolean => {
    const [dx, dy] = off(i);
    return plot[i] === 0 && dx * dx + dy * dy <= HOUSE_REACH && on.water[i] === 0 && on.deposit[i] === NONE;
  };
  const apart = (i: number): boolean =>
    [i - g.w - 1, i - g.w, i - g.w + 1, i - 1, i + 1, i + g.w - 1, i + g.w, i + g.w + 1].every(
      (j) => on.deposit[j] === undefined || on.deposit[j] === NONE,
    );
  const side = rule.house?.side ?? 0;
  for (const d of rule.firsts) {
    const k = DEPOSITS.indexOf(d);
    const bed = bedBy(g.w, plot, side, { room, apart }, (j) => suit(k, j));
    for (const i of bed) laying.put(i, d);
    laid[d] = bed.length;
  }
  laying.ground(salt, rule.ground);
  return laid;
}

/**
 * The tiles of a bed by the house: the square `side` by `side` whose tiles all have room and lie apart
 * from every other thing, and suit its thing best together (of two alike, the first in the land's
 * order); where none has, the best-suited tiles with room one by one, those apart first.
 */
function bedBy(
  w: number,
  plot: Int32Array,
  side: number,
  free: { readonly room: (i: number) => boolean; readonly apart: (i: number) => boolean },
  suit: (i: number) => number,
): number[] {
  const square = (i: number): number[] =>
    Array.from({ length: side * side }, (_, k) => i + Math.floor(k / side) * w + (k % side));
  let best: { tiles: number[]; score: number } | null = null;
  for (let i = 0; i < plot.length; i++) {
    if (plot[i] !== 0 || (i % w) + side > w) continue;
    const tiles = square(i);
    if (!tiles.every((j) => free.room(j) && free.apart(j))) continue;
    const score = tiles.reduce((sum, j) => sum + suit(j), 0);
    if (best === null || score > best.score) best = { tiles, score };
  }
  if (best !== null) return best.tiles;
  const one = Array.from(plot.keys()).filter((i) => free.room(i));
  const order = (i: number): number => (free.apart(i) ? 1 : 0);
  return one.toSorted((a, b) => order(b) - order(a) || suit(b) - suit(a) || a - b).slice(0, side * side);
}

/** Lays the tiles each role still has to lay, and clears them: how many tiles of their things were added. */
function layRoles(laying: Laying, roles: Role[], suit: (d: number, i: number) => number, salt: number): number {
  let laid = 0;
  roles.forEach((role, p) => {
    if (role.main !== null && role.mainTiles > 0)
      laid += laying.layIn(p, role.main, role.mainTiles, true, suit, salt + p);
    if (role.lesser !== null && role.lesserTiles > 0)
      laid += laying.layIn(p, role.lesser, role.lesserTiles, false, suit, salt + p);
    if (role.woodTiles > 0) laid += laying.layIn(p, "deadfall", role.woodTiles, true, suit, salt + p);
    [role.mainTiles, role.lesserTiles, role.woodTiles] = [0, 0, 0];
  });
  return laid;
}

/** All of a site's natural plots as one zone, owed what every zone is. */
const everywhere = (zones: readonly Zone[]): Zone => {
  const owed = noDeposits();
  for (const zone of zones) for (const d of DEPOSITS) owed[d] += zone.owed[d];
  return { plots: zones.flatMap((zone) => zone.plots), owed };
};

/**
 * What a ring of natural plots holds at least of a thing: what the guild land's ring of that number holds for as many tiles
 * as the land's ring has (its natural plots' and its guild plots' laid, `held`), less what those guild plots carry; past
 * the guild's last ring, the last's for each of as many tiles.
 */
function quota(ring: number, d: DepositName, tiles: number, held: Held | undefined): number {
  const last = GUILD_RINGS[LAST_RING];
  const own = GUILD_RINGS[ring];
  if (ring > LAST_RING || own === undefined) return last === undefined ? 0 : (last.holds[d] * tiles) / last.tiles;
  // As much as the guild ring holds for as many tiles as the land's ring has, less what its guild plots laid carry.
  const [heldTiles, carried] = [held?.tiles ?? 0, held?.holds[d] ?? 0];
  return Math.max(0, (own.holds[d] * (tiles + heldTiles)) / own.tiles - carried);
}

/** What the guild plots a land lays (a stamp) of a ring have: their tiles, and the tiles of each thing on them. */
export interface Held {
  readonly tiles: number;
  readonly holds: Readonly<Record<DepositName, number>>;
}

/** A bed of `size` tiles of `room` round a tile, grown a tile at a time, the nearest first with a little noise, so it is round but not a disc. */
export function blob(
  w: number,
  h: number,
  centre: number,
  size: number,
  room: ReadonlySet<number>,
  salt: number,
): number[] {
  const [cx, cy] = [centre % w, Math.floor(centre / w)];
  const bed = [centre];
  const near = new Int32Array(4);
  const edge = new Set<number>();
  const far = (i: number): number =>
    (((i % w) - cx) ** 2 + (Math.floor(i / w) - cy) ** 2) * (0.7 + 0.6 * hash(i, 1, salt));
  const reach = (size / Math.PI) * 2.2;
  while (bed.length < size) {
    for (const j of besideOf(bed[bed.length - 1] ?? 0, w, h, near))
      if (room.has(j) && !bed.includes(j) && ((j % w) - cx) ** 2 + (Math.floor(j / w) - cy) ** 2 <= reach) edge.add(j);
    if (edge.size === 0) break;
    const next = [...edge].reduce((best, i) => (far(i) < far(best) ? i : best));
    edge.delete(next);
    bed.push(next);
  }
  return bed;
}

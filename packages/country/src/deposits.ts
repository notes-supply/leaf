/**
 * What lies in a site's natural plots (`docs/COUNTRY.md`, section 6, step 5). The seed's clay, stone
 * and sand stay where they lie. A redwood stands for each `PER_REDWOOD` tiles of wood on a plot, in
 * its deepest wood, and a wood's floor is deadfall in drifts (`DRIFT`). Then beds of each thing are
 * laid, ring by ring, until each ring holds at least the rule's share of what the guild land's ring
 * of that number holds, and a ring past the guild land's last as much for its size as that last ring
 * (so most of a home's salvage lies in its fourth ring, as on the guild land, whatever its size).
 *
 * A bed lies where the land suggests (`suiting`): ore and stone on high ground and bare rock, sand and
 * clay by water and on low wet ground, tar on low wet ground and marsh, resin and deadfall in woods,
 * salvage and star crystal on open ground. It goes to the plot of its ring that suits it best, one
 * with its kind already a little better and one with other kinds a little worse, so a plot has one or
 * two things it is for, and never more than `BEDS_MOST` beds of one; inside the plot, round its best
 * tile, clear of its border and of every other bed, over a wood's drifts where it falls on them. A
 * noise of the site's own (`salt`) tips each choice, so two homes side by side are not alike.
 */
import { hash, vnoise } from "@sequoia-leaf/core/plane.ts";
import { item, NONE } from "@sequoia-leaf/factory";

import { SEED, type SiteGround, treesAround } from "./ground.ts";
import { besideOf } from "./grow.ts";
import { GUILD_RINGS, LAST_RING } from "./rings.ts";
import { type DepositName, DEPOSITS, noDeposits } from "./rule.ts";

/** How much of a wood's floor is deadfall: where its noise, a few tiles across, is over this. */
const DRIFT = 0.64;
/** Tiles of wood a plot has for each redwood on it. */
export const PER_REDWOOD = 125;
/** The most beds of one thing on a plot. */
const BEDS_MOST = 3;
/** The fewest tiles of a bed laid where no plot of its ring has room for one of its own size. */
const BED_LEAST = 4;
/** The fewest and most tiles of a bed of each thing. */
const BED: Readonly<Record<DepositName, readonly [number, number]>> = {
  deadfall: [10, 20],
  stone: [16, 32],
  ore: [16, 28],
  clay: [14, 26],
  sand: [16, 30],
  resin: [10, 18],
  salvage: [12, 24],
  tar: [14, 24],
  crystal: [3, 6],
};
/** The order beds are laid in: the scarce things first, so they find the room that suits them. */
const LAID: readonly DepositName[] = ["crystal", "salvage", "ore", "tar", "resin", "sand", "clay", "stone", "deadfall"];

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

/** What a natural plot has had laid in it: how many tiles and beds of each thing, and how many redwoods. */
export interface Laid {
  readonly tiles: Record<DepositName, number>;
  readonly beds: Record<DepositName, number>;
  redwoods: number;
  /** How many of its tiles beds lie on. */
  bedded: number;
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
    ].forEach((v, d) => (table[d * n + i] = v + 0.35 * vnoise(x / 40, y / 40, salt + d * 7919)));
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
      bedded: 0,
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

  /** Whether a tile has a redwood, water, or a thing other than `own` lying on it that is not a wood's drift. */
  #taken(j: number, own: number): boolean {
    const on = this.#on;
    const lies = on.deposit[j] !== NONE && on.deposit[j] !== own && this.#drift[j] === 0;
    return lies || on.trunk[j] === 1 || on.water[j] === 1;
  }

  /** The seed's clay, stone and sand where they lie; then each plot's redwoods; then a wood's drifts. */
  ground(salt: number): void {
    const g = this.#g;
    const stays: Readonly<Record<number, DepositName>> = {
      [SEED.clay]: "clay",
      [SEED.stone]: "stone",
      [SEED.sand]: "sand",
    };
    this.tiles.forEach((own) =>
      own.forEach((i) => stays[g.ground[i] ?? 0] !== undefined && this.put(i, stays[g.ground[i] ?? 0] ?? "clay")),
    );
    this.tiles.forEach((own, p) => this.#redwoods(own, p, salt));
    for (const own of this.tiles)
      for (const i of own) {
        const drifted = vnoise((i % g.w) / 3, Math.floor(i / g.w) / 3, salt) > DRIFT;
        if (g.ground[i] === SEED.trees && drifted && this.#on.deposit[i] === NONE && this.#on.trunk[i] === 0)
          this.put(i, "deadfall", true);
      }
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
   * Lays one bed of a thing in the ring's plot that suits it best (its kind already there a little
   * better, other kinds a little worse, none with `BEDS_MOST` of it), round the tile of the plot that
   * suits it best, and gives how many tiles it has: smaller where no plot has room for it whole, and 0
   * where none has room for a bed of `BED_LEAST`.
   */
  bed(b: Bedding): number {
    const [least, most] = BED[b.d];
    const size = Math.min(least + Math.floor(hash(b.need, b.k, b.salt) * (most - least + 1)), Math.max(least, b.need));
    for (const tried of [size, Math.ceil(size / 2)]) {
      const laid = this.#bedOf(b, tried, true);
      if (laid > 0) return laid;
    }
    return this.#bedOf(b, Math.min(size, BED_LEAST), false);
  }

  /** A bed of `size` tiles, if some plot of the ring has room for one (round its middle tile, where `round` says): how many tiles it has, or 0. */
  #bedOf(b: Bedding, size: number, round: boolean): number {
    const score = (p: number): number => {
      const own = this.laid[p];
      if (own === undefined || own.beds[b.d] >= BEDS_MOST) return -Infinity;
      const others = DEPOSITS.filter((d) => d !== b.d && own.beds[d] > 0).length;
      return (b.means.get(p) ?? 0) + 0.15 * own.beds[b.d] - 0.2 * others;
    };
    const w = this.#g.w;
    const ring = [-2 * w - 2, -2 * w + 2, 2 * w - 2, 2 * w + 2, -2 * w, 2 * w, -2, 2];
    for (const p of b.ours.toSorted((x, y) => score(y) - score(x) || x - y)) {
      if (score(p) === -Infinity) break;
      const room = new Set((this.tiles[p] ?? []).filter((i) => this.roomAt(i, p, b.d)));
      const roomy = [...room].filter((i) => !round || ring.every((d) => room.has(i + d)));
      if (roomy.length === 0 || room.size < size) continue;
      const centre = roomy.reduce((best, i) => (b.suit(b.k, i) > b.suit(b.k, best) ? i : best), roomy[0] ?? 0);
      const tiles = blob(w, this.#g.h, centre, size, room, b.salt + b.k);
      for (const i of tiles) this.put(i, b.d);
      const own = this.laid[p];
      if (own) {
        own.beds[b.d]++;
        own.bedded += tiles.length;
      }
      return tiles.length;
    }
    return 0;
  }
}

/** What a bed is laid by: the ring's plots and how well each suits the thing on the whole, the thing, and how much of it is still wanted. */
interface Bedding {
  readonly ours: readonly number[];
  readonly means: ReadonlyMap<number, number>;
  readonly suit: (d: number, i: number) => number;
  readonly k: number;
  readonly d: DepositName;
  readonly need: number;
  readonly salt: number;
}

/**
 * Lays what lies in a site's natural plots into the land's arrays (`Ground`), by the rule's share of
 * the guild land's rings (`share`), and gives what each plot has had laid in it. A ring is given beds
 * until it holds its share of each thing or beds lie on `CROWDED` of its tiles; what it could not
 * take goes to the next ring out, and what the last could not, back in, ring by ring, until each
 * ring is `FULL`. So a home holds its share whatever the size of its rings. Last, each ring is given
 * its deadfall again, which beds laid over a wood's drifts since may have taken.
 */
export function layDeposits(
  g: SiteGround,
  plots: Plotting,
  on: Ground,
  share: Readonly<Record<DepositName, number>>,
  salt: number,
): Laid[] {
  const laying = new Laying(g, plots.of, on, plots.rings.length);
  laying.ground(salt);
  const suit = suiting(g, on.water, salt);
  const rings = [...new Set(plots.rings)].toSorted((a, b) => a - b);
  const ringOf = (ring: number): number[] => plots.rings.flatMap((r, p) => (r === ring ? [p] : []));
  /** Each ring given what it wants of the things `of` names, what it cannot take carried out, and then back in. */
  const spread = (of: readonly DepositName[]): void => {
    let owed = noDeposits();
    for (const ring of rings) {
      const ours = ringOf(ring);
      const size = ours.reduce((sum, p) => sum + (laying.tiles[p]?.length ?? 0), 0);
      const want = noDeposits();
      for (const d of of) want[d] = Math.ceil(share[d] * quota(ring, d, size)) + owed[d];
      owed = fill(laying, ours, want, CROWDED, suit, salt);
    }
    for (const ring of rings.toReversed()) {
      const ours = ringOf(ring);
      const want = noDeposits();
      for (const d of of) want[d] = owed[d] + ours.reduce((sum, p) => sum + (laying.laid[p]?.tiles[d] ?? 0), 0);
      owed = fill(laying, ours, want, FULL, suit, salt);
    }
  };
  spread(DEPOSITS);
  // A bed laid over a wood's drift since may have taken some of a ring's deadfall: it is given again.
  spread(["deadfall"]);
  return laying.laid;
}

/** How much of a ring beds lie on, at most, before what it is still owed goes to the next ring out; and before it goes back in. */
const CROWDED = 0.4;
const FULL = 0.55;

/** Gives a ring's plots beds until they hold what is wanted of each thing, or beds lie on `most` of their tiles; gives what is still wanted. */
function fill(
  laying: Laying,
  ours: readonly number[],
  want: Readonly<Record<DepositName, number>>,
  most: number,
  suit: (d: number, i: number) => number,
  salt: number,
): Record<DepositName, number> {
  const left = noDeposits();
  const size = ours.reduce((sum, p) => sum + (laying.tiles[p]?.length ?? 0), 0);
  const bedded = (): number => ours.reduce((sum, p) => sum + (laying.laid[p]?.bedded ?? 0), 0);
  for (const d of LAID) {
    const k = DEPOSITS.indexOf(d);
    let have = ours.reduce((sum, p) => sum + (laying.laid[p]?.tiles[d] ?? 0), 0);
    if (have >= want[d]) continue;
    const means = new Map(ours.map((p) => [p, meanOf(laying.tiles[p] ?? [], (i) => suit(k, i))]));
    for (let bed = 1; have < want[d] && bed > 0 && bedded() < size * most; have += bed)
      bed = laying.bed({ ours, means, suit, k, d, need: want[d] - have, salt });
    left[d] = Math.max(0, want[d] - have);
  }
  return left;
}

/** What a ring of natural plots holds at least of a thing: the guild land's ring of that number's, or past its last, the last's for each of as many tiles. */
function quota(ring: number, d: DepositName, tiles: number): number {
  const last = GUILD_RINGS[LAST_RING];
  if (ring <= LAST_RING) return GUILD_RINGS[ring]?.holds[d] ?? 0;
  return last === undefined ? 0 : (last.holds[d] * tiles) / last.tiles;
}

const meanOf = (tiles: readonly number[], f: (i: number) => number): number =>
  tiles.length === 0 ? 0 : tiles.reduce((sum, i) => sum + f(i), 0) / tiles.length;

/** A bed of `size` tiles of `room` round a tile, grown a tile at a time, the nearest first with a little noise, so it is round but not a disc. */
function blob(w: number, h: number, centre: number, size: number, room: ReadonlySet<number>, salt: number): number[] {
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

/**
 * The fields of the land that change slowly, read at the points of a lattice `LATTICE` tiles apart
 * and drawn straight between: the smooth height (the broad height, what a shallow hollow is raised
 * by, and the middling hills, calmed under a lake so that its shore follows the broad lie of the
 * land), and the slow fields of `LOW` (how wooded, how wet, where pine grows, where rock faces may
 * be). A point's fields are kept a while once read, so the tiles of a chunk, and a tile read alone
 * with the four beside it, read each point once; and both read exactly the same numbers. A point is
 * kept in a slot of its own parity (`slotOf`), so the four points round a tile are never kept in
 * one slot and one of them never stands in for another.
 */
import { LOW_COUNT, lowAt, lowOf } from "./cover.ts";
import { broad, hollows } from "./relief.ts";
import type { LakeNear, Waters } from "./waters.ts";

export const LATTICE = 4;
/** Points kept at once (a power of two), and the numbers kept for each: the smooth height, then `LOW`. */
const KEPT = 2048;
/** Where a lattice point's fields are kept: a slot chosen by the hash of its pair of points across and down, and within that by which of the pair it is each way, so that the four points round a tile, being of four parities, are kept in four slots. */
export const slotOf = (i: number, j: number): number =>
  (((Math.imul(i >> 1, 73856093) ^ Math.imul(j >> 1, 19349663)) & (KEPT / 4 - 1)) << 2) | ((j & 1) << 1) | (i & 1);
const FIELDS = 1 + LOW_COUNT;
/** Tiles along a side of the blocks whose bounds are kept (`bounds`), and how many are kept (a power of two). */
const BOUND_BLOCK = 16;
const BOUNDS_KEPT = 8192;
/** How many of the lattice's points' smooth heights are kept on their own (a power of two, and a multiple of `KEPT`'s slots). */
const SMOOTH_KEPT = 16384;
/** The most points along a side of a block made ready at once. */
const BLOCK_MOST = 16;

export class Fields {
  readonly #seed: number;
  readonly #waters: Waters;
  /** Across and down. */
  readonly #pi = new Float64Array(KEPT).fill(Number.NaN);
  readonly #pj = new Float64Array(KEPT).fill(Number.NaN);
  readonly #v = new Float64Array(KEPT * FIELDS);
  readonly #lake: LakeNear = { level: Number.NaN, inside: 0, gx: 0, gy: 0 };
  /** The four points round the tile last asked about (where their fields are kept), the first of them, and how far across and down between them it is. */
  #a = 0;
  #b = 0;
  #c = 0;
  #d = 0;
  #u = 0;
  #w = 0;
  #i = Number.NaN;
  #j = Number.NaN;
  /** A block of points made ready (`ready`): its first point, how many a side, and where each one's fields are kept. */
  #i0 = 0;
  #j0 = 0;
  #n = 0;
  readonly #ready = new Int32Array(BLOCK_MOST * BLOCK_MOST);
  /** The blocks whose bounds are kept (`bounds`): which block each slot keeps, across and down, and its bounds. */
  readonly #boundI = new Float64Array(BOUNDS_KEPT).fill(Number.NaN);
  readonly #boundJ = new Float64Array(BOUNDS_KEPT).fill(Number.NaN);
  readonly #boundLeast = new Float64Array(BOUNDS_KEPT);
  readonly #boundSteep = new Float64Array(BOUNDS_KEPT);
  /** The lattice's points whose smooth height alone is kept (`#smoothOf`). */
  readonly #smoothI = new Float64Array(SMOOTH_KEPT).fill(Number.NaN);
  readonly #smoothJ = new Float64Array(SMOOTH_KEPT).fill(Number.NaN);
  readonly #smoothV = new Float64Array(SMOOTH_KEPT);

  constructor(seed: number, waters: Waters) {
    this.#seed = seed;
    this.#waters = waters;
  }

  /** Read and kept first, where they are not. */
  #point(i: number, j: number): number {
    const slot = slotOf(i, j);
    const at = slot * FIELDS;
    if (this.#pi[slot] === i && this.#pj[slot] === j) return at;
    const [x, y] = [i * LATTICE, j * LATTICE];
    // The smooth height as it is kept on its own, where a block's bounds have asked for it already.
    this.#v[at] = this.#smoothOf(i, j);
    lowAt(x, y, this.#seed, this.#v, at + 1);
    this.#pi[slot] = i;
    this.#pj[slot] = j;
    return at;
  }

  /**
   * Makes ready the points over a box of tiles (`x0`, `y0`, `size` a side, at most a dozen lattice
   * steps), so that its tiles find their points without looking them up: what a chunk does first.
   */
  ready(x0: number, y0: number, size: number): void {
    const [i0, j0] = [Math.floor(x0 / LATTICE), Math.floor(y0 / LATTICE)];
    const n = Math.min(BLOCK_MOST, Math.floor((x0 + size) / LATTICE) - i0 + 2);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) this.#ready[j * n + i] = this.#point(i0 + i, j0 + j);
    [this.#i0, this.#j0, this.#n] = [i0, j0, n];
    // Points were looked up: the four last found may no longer be in their slots.
    this.#i = Number.NaN;
  }

  /**
   * The least smooth height over a box of tiles (`x0`, `y0` to `x1`, `y1`, both in it), and the most
   * its slope can be anywhere in it, a tile, into `out`: by the lattice's points round it, between
   * which the smooth height is drawn straight (so it is never lower than the lowest of them, and its
   * slope never steeper than the steepest step between two of them, both ways at once). Worked out a
   * block of `BOUND_BLOCK` tiles at a time and kept.
   */
  bounds(x0: number, y0: number, x1: number, y1: number, out: { least: number; steepest: number }): void {
    let [least, steepest] = [Number.POSITIVE_INFINITY, 0];
    for (let j = Math.floor(y0 / BOUND_BLOCK); j <= Math.floor(y1 / BOUND_BLOCK); j++)
      for (let i = Math.floor(x0 / BOUND_BLOCK); i <= Math.floor(x1 / BOUND_BLOCK); i++) {
        const at = this.#block(i, j);
        least = Math.min(least, this.#boundLeast[at] ?? 0);
        steepest = Math.max(steepest, this.#boundSteep[at] ?? 0);
      }
    out.least = least;
    out.steepest = steepest;
  }

  /** Where a block's bounds are kept (worked out first, where they are not): the least smooth height over its tiles and the steepest its slope can be. */
  #block(i: number, j: number): number {
    const at = (((Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) >>> 0) & (BOUNDS_KEPT - 1)) >>> 0;
    if (this.#boundI[at] === i && this.#boundJ[at] === j) return at;
    const steps = BOUND_BLOCK / LATTICE;
    const [pi, pj] = [i * steps, j * steps];
    const v = new Float64Array((steps + 2) * (steps + 2));
    for (let b = 0; b <= steps + 1; b++)
      for (let a = 0; a <= steps + 1; a++) v[b * (steps + 2) + a] = this.#smoothOf(pi + a, pj + b);
    let [least, step] = [Number.POSITIVE_INFINITY, 0];
    for (let b = 0; b <= steps + 1; b++)
      for (let a = 0; a <= steps + 1; a++) {
        const here = v[b * (steps + 2) + a] ?? 0;
        least = Math.min(least, here);
        if (a > 0) step = Math.max(step, Math.abs(here - (v[b * (steps + 2) + a - 1] ?? 0)));
        if (b > 0) step = Math.max(step, Math.abs(here - (v[(b - 1) * (steps + 2) + a] ?? 0)));
      }
    this.#boundI[at] = i;
    this.#boundJ[at] = j;
    this.#boundLeast[at] = least;
    this.#boundSteep[at] = (step / LATTICE) * Math.SQRT2;
    return at;
  }

  /** The smooth height at a point of the lattice (`i`, `j`), as `#point` works it out, kept a while on its own: what a block's bounds are worked out from. */
  #smoothOf(i: number, j: number): number {
    const at = slotOf(i, j) & (SMOOTH_KEPT - 1);
    if (this.#smoothI[at] === i && this.#smoothJ[at] === j) return this.#smoothV[at] ?? 0;
    const [x, y] = [i * LATTICE, j * LATTICE];
    const b = broad(x, y, this.#seed);
    const calm = 1 - 0.85 * this.#waters.lake(x, y, this.#lake).inside;
    const v = b + this.#waters.raise(x, y) + hollows(x, y, b, this.#seed) * calm;
    [this.#smoothI[at], this.#smoothJ[at], this.#smoothV[at]] = [i, j, v];
    return v;
  }

  /** From the block made ready where it is in it, else looked up. */
  #found(i: number, j: number): number {
    const [di, dj] = [i - this.#i0, j - this.#j0];
    if (di >= 0 && dj >= 0 && di < this.#n && dj < this.#n) {
      const at = this.#ready[dj * this.#n + di] ?? 0;
      // A point made ready may since have been put out of its slot by another.
      if (this.#pi[at / FIELDS] === i && this.#pj[at / FIELDS] === j) return at;
    }
    return this.#point(i, j);
  }

  /**
   * Finds the four points round a tile, where their fields are kept, and how far across and down
   * between them the tile is. A tile in the same cell of the lattice as the last asked about uses
   * the same four slots: nothing has been looked up since, and the four are of four parities, so none
   * has put out another. A tile in the next cell east keeps the two points the cells share, as the
   * two it looks up are of the other parity across and put out neither.
   */
  #round(x: number, y: number): void {
    const i = Math.floor(x / LATTICE);
    const j = Math.floor(y / LATTICE);
    if (j === this.#j && i === this.#i + 1) {
      [this.#a, this.#c] = [this.#b, this.#d];
      this.#b = this.#found(i + 1, j);
      this.#d = this.#found(i + 1, j + 1);
      this.#i = i;
    } else if (i !== this.#i || j !== this.#j) {
      this.#a = this.#found(i, j);
      this.#b = this.#found(i + 1, j);
      this.#c = this.#found(i, j + 1);
      this.#d = this.#found(i + 1, j + 1);
      this.#i = i;
      this.#j = j;
    }
    this.#u = (x - i * LATTICE) / LATTICE;
    this.#w = (y - j * LATTICE) / LATTICE;
  }

  /**
   * Where the fields of the lattice's point a tile stands on are kept, or -1 for a tile that
   * stands on none. On a point the three beside it weigh nothing, so a tile there is read from
   * that point alone, the others not found and not worked out for it: the same numbers (a point's
   * own, to which nothing is added), at a quarter of the cost where they are not kept. Every texel
   * of a map of the region stands on a point.
   */
  #on(x: number, y: number): number {
    if (x % LATTICE !== 0 || y % LATTICE !== 0) return -1;
    const [i, j] = [x / LATTICE, y / LATTICE];
    const slot = slotOf(i, j);
    // Working a point out puts another out of its slot: the four last found may no longer be in theirs.
    if (this.#pi[slot] !== i || this.#pj[slot] !== j) this.#i = Number.NaN;
    return this.#point(i, j);
  }

  /** Field `k`: 0 the smooth height, then `LOW`. */
  #between(k: number): number {
    const f = this.#v;
    const u = this.#u;
    const top = (f[this.#a + k] ?? 0) * (1 - u) + (f[this.#b + k] ?? 0) * u;
    const low = (f[this.#c + k] ?? 0) * (1 - u) + (f[this.#d + k] ?? 0) * u;
    return top * (1 - this.#w) + low * this.#w;
  }

  /**
   * One field (0 the smooth height, then `LOW`) over a box of tiles (`x0`, `y0`, `w` by `h`), row by
   * row into `out`: what `smooth` and `low` give tile by tile, the very same numbers by the very
   * same sums, without finding each tile's four points again, and with only that one field read at
   * each point of the lattice (`#smoothOf`, `lowOf`), not all thirteen. For whoever reads whole
   * chunks of one or two fields and nothing else of the tiles (`Land.facesOf`).
   */
  over(x0: number, y0: number, w: number, h: number, k: number, out: Float64Array): void {
    const i0 = Math.floor(x0 / LATTICE);
    const points = Math.floor((x0 + w - 1) / LATTICE) - i0 + 2;
    // The field at the points of the two rows of the lattice a row of tiles lies between, read once for every row of tiles between them.
    const [above, below] = [new Float64Array(points), new Float64Array(points)];
    let read = Number.NaN;
    for (let ty = 0; ty < h; ty++) {
      const y = y0 + ty;
      const j = Math.floor(y / LATTICE);
      if (j !== read) {
        for (let p = 0; p < points; p++) {
          above[p] = this.#one(i0 + p, j, k);
          below[p] = this.#one(i0 + p, j + 1, k);
        }
        read = j;
      }
      const v = (y - j * LATTICE) / LATTICE;
      for (let tx = 0; tx < w; tx++) {
        const i = Math.floor((x0 + tx) / LATTICE);
        const u = (x0 + tx - i * LATTICE) / LATTICE;
        const p = i - i0;
        const top = (above[p] ?? 0) * (1 - u) + (above[p + 1] ?? 0) * u;
        const low = (below[p] ?? 0) * (1 - u) + (below[p + 1] ?? 0) * u;
        out[ty * w + tx] = top * (1 - v) + low * v;
      }
    }
  }

  /** One field (0 the smooth height, then `LOW`) at a point of the lattice: the number `#point` keeps for it, read alone. */
  #one(i: number, j: number, k: number): number {
    return k === 0 ? this.#smoothOf(i, j) : lowOf(i * LATTICE, j * LATTICE, this.#seed, k - 1);
  }

  smooth(x: number, y: number): number {
    const on = this.#on(x, y);
    if (on >= 0) return this.#v[on] ?? 0;
    this.#round(x, y);
    return this.#between(0);
  }

  /** A tile east and a tile south, into `out`: drawn straight between the four points round it. */
  slope(x: number, y: number, out: { gx: number; gy: number }): void {
    this.#round(x, y);
    const f = this.#v;
    const [a, b, c, d] = [f[this.#a] ?? 0, f[this.#b] ?? 0, f[this.#c] ?? 0, f[this.#d] ?? 0];
    out.gx = ((b - a) * (1 - this.#w) + (d - c) * this.#w) / LATTICE;
    out.gy = ((c - a) * (1 - this.#u) + (d - b) * this.#u) / LATTICE;
  }

  /** By its place in `LOW`. */
  low(x: number, y: number, k: number): number {
    const on = this.#on(x, y);
    if (on >= 0) return this.#v[on + k + 1] ?? 0;
    this.#round(x, y);
    return this.#between(k + 1);
  }

  /** In the order of `LOW`. */
  lows(x: number, y: number, out: Float64Array): void {
    const on = this.#on(x, y);
    if (on >= 0) {
      for (let k = 1; k < FIELDS; k++) out[k - 1] = this.#v[on + k] ?? 0;
      return;
    }
    this.#round(x, y);
    for (let k = 1; k < FIELDS; k++) out[k - 1] = this.#between(k);
  }
}

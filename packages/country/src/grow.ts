/**
 * Natural plots: the tiles of a site no plot of the stamp
 * holds, divided into plots of about `about` tiles. Every plot grows from a start tile of its own over
 * the tiles round it, all of them at once and the cheapest step first (`grow`), a step to any of the
 * eight tiles round a tile costing alike, so on even ground plots meet along straight lines across
 * and down, as fields do. A step onto ground of another kind (`Field.kinds`: open, wood, water) costs
 * `EDGE` more, and a step up or down a band of the land's height (`Field.bands`) `BAND` more, so where
 * the ground changes near a border, the border runs along it: a wood's edge, a bank, a brow.
 *
 * The starts lie on a grid `about`'s side apart, set off and shaken by the site's own chance (`salt`),
 * each on ground wide enough to build on (`WIDE`); a piece of the free tiles no start falls on has one
 * at its middle. A tile reached across a corner alone is mended into the plot round it (`mended`), so
 * every plot is in one piece. Then a plot of fewer than `least` tiles, one that another plot alone
 * surrounds, or one with nowhere `ROOM` tiles across (a strip between the stamp and the outline)
 * joins the plot it shares the most border with, and a plot of more than `LARGEST` times `about` is
 * grown again as two. A piece of the free tiles too small for a plot, which touches no other, is no
 * plot's.
 */
import { hashU } from "@sequoia-leaf/core/plane.ts";

/** What a step onto ground of another kind costs more than a step (`STEP`) across the same. */
export const EDGE = 10;
/** What a step up or down a band of the land's height costs more. */
const BAND = 5;
const STEP = 2;
/** How far a start is shaken off its place on the grid, at most, as a share of the grid's side. */
const SHAKE = 0.2;
/** A plot of more than this times `about` tiles is grown again as two. */
const LARGEST = 1.8;
/** Times plots too large are halved and the pieces joined again, at most. */
const HALVINGS = 3;
/** Tiles across a square of free tiles a start's tile is the middle of. */
const WIDE = 7;
/** Tiles across a square of a plot's own that some tile of it, at least, is the middle of. */
const ROOM = 7;

/** The eight tiles round a tile in a box `w` by `h` (the four beside it, then the four corners), or -1 off the box. */
function roundOf(i: number, w: number, h: number, out: number[]): number[] {
  const [x, y] = [i % w, Math.floor(i / w)];
  [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ].forEach(([dx = 0, dy = 0], k) => {
    const [nx, ny] = [x + dx, y + dy];
    out[k] = nx < 0 || ny < 0 || nx >= w || ny >= h ? -1 : ny * w + nx;
  });
  return out;
}

/**
 * The four tiles beside a tile in a box `w` by `h` (west, east, north, south), or -1 off the box, into `out`: a plain
 * array, which a loop walks many times faster than a typed one (12-13: half a great estate's laying was that walk).
 */
export function besideOf(i: number, w: number, h: number, out: number[]): number[] {
  const x = i % w;
  out[0] = x > 0 ? i - 1 : -1;
  out[1] = x < w - 1 ? i + 1 : -1;
  out[2] = i >= w ? i - w : -1;
  out[3] = i < w * (h - 1) ? i + w : -1;
  return out;
}

/** A binary heap of whole numbers, the least first. */
class Heap {
  readonly #keys: number[] = [];

  push(key: number): void {
    const keys = this.#keys;
    let at = keys.length;
    keys.push(key);
    while (at > 0) {
      const up = (at - 1) >> 1;
      if ((keys[up] ?? 0) <= key) break;
      keys[at] = keys[up] ?? 0;
      at = up;
    }
    keys[at] = key;
  }

  pop(): number | undefined {
    const keys = this.#keys;
    const top = keys[0];
    const last = keys.pop();
    if (keys.length > 0 && last !== undefined) this.#sink(last);
    return top;
  }

  /** Puts a key at the top and lets it sink to its place. */
  #sink(key: number): void {
    const keys = this.#keys;
    let at = 0;
    for (let low = 1; low < keys.length; low = at * 2 + 1) {
      if (low + 1 < keys.length && (keys[low + 1] ?? 0) < (keys[low] ?? 0)) low++;
      if ((keys[low] ?? 0) >= key) break;
      keys[at] = keys[low] ?? 0;
      at = low;
    }
    keys[at] = key;
  }
}

/** The free tiles of a box, the kind of ground (`EDGE`) and the band of height (`BAND`) of each, and the box's size. */
export interface Field {
  readonly free: Uint8Array;
  readonly kinds: Uint8Array;
  readonly bands: Uint8Array;
  readonly w: number;
  readonly h: number;
}

/**
 * Grows plots from their starts over the tiles `within` says, the cheapest step first: `of` is set to
 * each tile's plot, the start's place in `starts`, and left as it was on a tile none reaches.
 */
function grow(field: Field, starts: readonly number[], within: (i: number) => boolean, of: Int32Array): void {
  const { kinds, bands, w, h } = field;
  // A key is a tile's cost times the field's tiles, plus the tile: one number, ordered by cost and then by tile, for a
  // field of any size (12-13: one of 1 << 17 tiles dropped every tile past it, the far side of a great estate).
  const KEY = w * h;
  const cost = new Float64Array(w * h).fill(Infinity);
  const heap = new Heap();
  starts.forEach((t, n) => {
    cost[t] = 0;
    of[t] = n;
    heap.push(t);
  });
  const near = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let key = heap.pop(); key !== undefined; key = heap.pop()) {
    const [c, t] = [Math.floor(key / KEY), key % KEY];
    if (c > (cost[t] ?? 0)) continue;
    for (const j of roundOf(t, w, h, near)) {
      if (j < 0 || !within(j)) continue;
      const next = c + STEP + (kinds[j] === kinds[t] ? 0 : EDGE) + (bands[j] === bands[t] ? 0 : BAND);
      if (next >= (cost[j] ?? 0)) continue;
      cost[j] = next;
      of[j] = of[t] ?? -1;
      heap.push(next * KEY + j);
    }
  }
}

/** Steps from the nearest of some tiles to each tile `within` reaches, lowered where a new tile is nearer: a walk out from `from`. */
function nearer(field: Field, from: number, within: (i: number) => boolean, steps: Int32Array): void {
  const todo = [from];
  steps[from] = 0;
  const near = [0, 0, 0, 0];
  for (let k = 0; k < todo.length; k++) {
    const t = todo[k] ?? 0;
    for (const j of besideOf(t, field.w, field.h, near))
      if (j >= 0 && within(j) && (steps[j] ?? 0) > (steps[t] ?? 0) + 1) {
        steps[j] = (steps[t] ?? 0) + 1;
        todo.push(j);
      }
  }
}

/** 1 on each tile that is the middle of a square `side` tiles across all of whose tiles `keep` says are kept. */
function squaresIn(keep: (i: number) => boolean, w: number, h: number, side: number): Uint8Array {
  const sum = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      sum[(y + 1) * (w + 1) + x + 1] =
        (keep(y * w + x) ? 1 : 0) +
        (sum[y * (w + 1) + x + 1] ?? 0) +
        (sum[(y + 1) * (w + 1) + x] ?? 0) -
        (sum[y * (w + 1) + x] ?? 0);
  const r = side >> 1;
  return Uint8Array.from({ length: w * h }, (_, i) => {
    const [x0, y0] = [(i % w) - r, Math.floor(i / w) - r];
    const [x1, y1] = [x0 + side, y0 + side];
    if (x0 < 0 || y0 < 0 || x1 > w || y1 > h) return 0;
    const at = (x: number, y: number): number => sum[y * (w + 1) + x] ?? 0;
    return at(x1, y1) - at(x0, y1) - at(x1, y0) + at(x0, y0) === side * side ? 1 : 0;
  });
}

/** Starts on a grid `side` tiles apart, set off and shaken by `salt`, each on a tile wide enough to build on; and one at the middle of each piece of at least `least` tiles none falls on. */
function gridded(field: Field, wide: Uint8Array, side: number, least: number, salt: number): number[] {
  const { w, h } = field;
  const [ox, oy] = [hashU(salt, 1) % side, hashU(salt, 2) % side];
  const shake = Math.round(side * SHAKE);
  const starts: number[] = [];
  for (let gy = oy - side; gy < h + side; gy += side)
    for (let gx = ox - side; gx < w + side; gx += side) {
      const [jx, jy] = [
        (hashU(gx, gy, salt) % (2 * shake + 1)) - shake,
        (hashU(gy, gx, salt + 3) % (2 * shake + 1)) - shake,
      ];
      const [x, y] = [gx + jx, gy + jy];
      if (x >= 0 && y >= 0 && x < w && y < h && wide[y * w + x] === 1) starts.push(y * w + x);
    }
  const had = new Set(starts);
  for (const piece of piecesOf(field))
    if (piece.length >= least && !piece.some((t) => had.has(t))) starts.push(middleOf(piece, w, (i) => wide[i] === 1));
  return starts;
}

/** Of some tiles, the one nearest their middle among those `fit` says (any where none does), the first of two as near. */
function middleOf(tiles: readonly number[], w: number, fit: (i: number) => boolean = () => true): number {
  let [sx, sy] = [0, 0];
  for (const t of tiles) [sx, sy] = [sx + (t % w), sy + Math.floor(t / w)];
  const [mx, my] = [sx / tiles.length, sy / tiles.length];
  const some = tiles.some(fit);
  let [best, far] = [tiles[0] ?? 0, Infinity];
  for (const t of tiles) {
    const d = ((t % w) - mx) ** 2 + (Math.floor(t / w) - my) ** 2;
    if (d < far && (!some || fit(t))) [best, far] = [t, d];
  }
  return best;
}

/** The pieces of the free tiles, joined across and down: each its tiles, in order. */
function piecesOf(field: Field): number[][] {
  const { free, w, h } = field;
  const seen = new Uint8Array(w * h);
  const pieces: number[][] = [];
  const near = [0, 0, 0, 0];
  for (let i = 0; i < w * h; i++) {
    if (free[i] !== 1 || seen[i] === 1) continue;
    seen[i] = 1;
    const piece = [i];
    for (let k = 0; k < piece.length; k++)
      for (const j of besideOf(piece[k] ?? 0, w, h, near))
        if (j >= 0 && free[j] === 1 && seen[j] === 0) {
          seen[j] = 1;
          piece.push(j);
        }
    pieces.push(piece.toSorted((a, b) => a - b));
  }
  return pieces;
}

/** Natural plots of a field: each free tile's plot (-1 for none), and how many there are, numbered in the order of their first tiles. */
export interface Grown {
  readonly of: Int32Array;
  readonly count: number;
}

/**
 * Divides a field's free tiles into plots of about `about` tiles, none under `least`, the starts set by `salt`. Where
 * `near` says so of a tile, plots there are of about `near.about` instead (a home's nearer rings): the starts of each size
 * on its own grid, kept where their size is the tile's, so the two meet where their plots do, along the ground.
 */
export function growPlots(
  field: Field,
  about: number,
  least: number,
  salt: number,
  near: { readonly about: number; readonly at: (i: number) => boolean } | null = null,
): Grown {
  const { free, w, h } = field;
  const isFree = (i: number): boolean => free[i] === 1;
  const wide = squaresIn(isFree, w, h, WIDE);
  const sizeAt = (i: number): number => (near !== null && near.at(i) ? near.about : about);
  const starts =
    near === null
      ? gridded(field, wide, Math.round(Math.sqrt(about)), least, salt)
      : [
          ...gridded(field, wide, Math.round(Math.sqrt(near.about)), least, salt).filter((i) => near.at(i)),
          ...gridded(field, wide, Math.round(Math.sqrt(about)), least, salt + 5).filter((i) => !near.at(i)),
        ];
  // The two grids may share a start: once each.
  const once = near === null ? starts : [...new Set(starts)];
  const of = new Int32Array(w * h).fill(-1);
  grow(field, once, isFree, of);
  let count = joined(field, of, mended(field, of, once.length), least);
  // Joining may make a plot too large again, and halving too small: so in turn, a few times at most.
  const tooLarge = (): boolean => tilesOf(of, count).some((t) => t.length > sizeAt(t[0] ?? 0) * LARGEST);
  for (let round = 0; round < HALVINGS && tooLarge(); round++)
    count = joined(
      field,
      of,
      mended(
        field,
        of,
        halved(field, of, count, (i) => sizeAt(i) * LARGEST),
      ),
      least,
    );
  return { of, count: numbered(of, count) };
}

/**
 * Each plot in one piece, joined across and down: of a plot in more than one, the largest piece stays
 * and each other joins the plot it shares the most border with (a piece reached across a corner
 * alone, from a growth that steps to corners). Gives how many plots there are.
 */
function mended(field: Field, of: Int32Array, count: number): number {
  while (mendOnce(field, of, count));
  return count;
}

/** Joins each piece of a plot but its largest to the plot it shares the most border with; says whether there was any. */
function mendOnce(field: Field, of: Int32Array, count: number): boolean {
  const { w, h } = field;
  const piece = new Int32Array(of.length).fill(-1);
  const pieces: { plot: number; tiles: number[] }[] = [];
  const near = [0, 0, 0, 0];
  for (let i = 0; i < of.length; i++) {
    const p = of[i] ?? -1;
    if (p < 0 || piece[i] !== -1) continue;
    const tiles = [i];
    piece[i] = pieces.length;
    for (let k = 0; k < tiles.length; k++)
      for (const j of besideOf(tiles[k] ?? 0, w, h, near))
        if (j >= 0 && of[j] === p && piece[j] === -1) {
          piece[j] = pieces.length;
          tiles.push(j);
        }
    pieces.push({ plot: p, tiles });
  }
  const largest = new Int32Array(count).fill(-1);
  pieces.forEach((pc, k) => {
    const best = pieces[largest[pc.plot] ?? -1];
    if (best === undefined || pc.tiles.length > best.tiles.length) largest[pc.plot] = k;
  });
  let any = false;
  pieces.forEach((pc, k) => {
    if (largest[pc.plot] === k) return;
    any = true;
    const by = new Map<number, number>();
    for (const t of pc.tiles)
      for (const j of besideOf(t, w, h, near)) {
        const q = j < 0 ? -1 : (of[j] ?? -1);
        if (q >= 0 && q !== pc.plot) by.set(q, (by.get(q) ?? 0) + 1);
      }
    const into = [...by].toSorted((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? -1;
    for (const t of pc.tiles) of[t] = into;
  });
  return any;
}

/** Each plot's tiles, in order. */
function tilesOf(of: Int32Array, count: number): number[][] {
  const tiles: number[][] = Array.from({ length: count }, () => []);
  for (let i = 0; i < of.length; i++) {
    const p = of[i] ?? -1;
    if (p >= 0) tiles[p]?.push(i);
  }
  return tiles;
}

/** For each plot, how many tile sides it shares with each other plot, and whether it meets a tile that is no plot's or the box's edge. */
function bordersOf(field: Field, of: Int32Array, count: number): { shared: Map<number, number>[]; open: Uint8Array } {
  const shared = Array.from({ length: count }, () => new Map<number, number>());
  const open = new Uint8Array(count);
  const near = [0, 0, 0, 0];
  of.forEach((p, i) => {
    if (p < 0) return;
    for (const j of besideOf(i, field.w, field.h, near)) {
      const q = j < 0 ? -1 : (of[j] ?? -1);
      if (q < 0) open[p] = 1;
      else if (q !== p) shared[p]?.set(q, (shared[p]?.get(q) ?? 0) + 1);
    }
  });
  return { shared, open };
}

/** Whether each plot has a square `ROOM` tiles across all its own: one with none is a strip. */
function roomyOf(field: Field, of: Int32Array, count: number): Uint8Array {
  const roomy = new Uint8Array(count);
  const r = ROOM >> 1;
  for (let i = 0; i < of.length; i++) {
    const p = of[i] ?? -1;
    if (p < 0 || roomy[p] === 1) continue;
    const [x, y] = [i % field.w, Math.floor(i / field.w)];
    if (x < r || y < r || x + r >= field.w || y + r >= field.h) continue;
    let all = true;
    for (let dy = -r; dy <= r && all; dy++)
      for (let dx = -r; dx <= r && all; dx++) all = of[i + dy * field.w + dx] === p;
    if (all) roomy[p] = 1;
  }
  return roomy;
}

/**
 * Joins each plot of fewer than `least` tiles, each that one other plot alone surrounds, and each
 * that is a strip (`roomyOf`), to the plot it shares the most border with (the first of two alike),
 * until none is left; a plot under `least` that touches no other is no plot. Gives how many plots
 * there are, numbered anew.
 */
function joined(field: Field, of: Int32Array, count: number, least: number): number {
  for (;;) {
    const sizes = tilesOf(of, count).map((tiles) => tiles.length);
    const { shared, open } = bordersOf(field, of, count);
    const roomy = roomyOf(field, of, count);
    const lone = (p: number): boolean =>
      (sizes[p] ?? 0) < least || roomy[p] === 0 || (open[p] === 0 && shared[p]?.size === 1);
    const p = sizes.findIndex((size, q) => size > 0 && (shared[q]?.size ?? 0) > 0 && lone(q));
    if (p < 0) {
      sizes.forEach((size, q) => {
        if (size > 0 && size < least) of.forEach((r, i) => r === q && (of[i] = -1));
      });
      return numbered(of, count);
    }
    let into = -1;
    for (const [q, n] of shared[p] ?? [])
      if (into < 0 || n > (shared[p]?.get(into) ?? 0) || (n === shared[p]?.get(into) && q < into)) into = q;
    of.forEach((r, i) => r === p && (of[i] = into));
  }
}

/** Grows each plot of more than `most` tiles again as two, from the two of its tiles furthest apart by steps, until none is. Gives how many plots there are. */
function halved(field: Field, of: Int32Array, count: number, most: (i: number) => number): number {
  let plots = count;
  for (let p = 0; p < plots; p++) {
    const tiles = tilesOf(of, plots)[p] ?? [];
    if (tiles.length <= most(tiles[0] ?? 0)) continue;
    const within = (i: number): boolean => of[i] === p;
    const a = furthest(field, tiles, tiles[0] ?? 0, within);
    const b = furthest(field, tiles, a, within);
    const two = new Int32Array(of.length).fill(-1);
    grow(field, [a, b], within, two);
    for (const t of tiles) if (two[t] === 1) of[t] = plots;
    plots++;
    p--;
  }
  return plots;
}

/** Of some tiles, the furthest by steps from one of them (the first of two as far). */
function furthest(field: Field, tiles: readonly number[], from: number, within: (i: number) => boolean): number {
  const steps = new Int32Array(field.w * field.h).fill(2 ** 30);
  nearer(field, from, within, steps);
  let far = from;
  for (const t of tiles) if ((steps[t] ?? 0) > (steps[far] ?? 0)) far = t;
  return far;
}

/** Numbers the plots anew in the order of their first tiles, leaving out any of no tiles. Gives how many there are. */
function numbered(of: Int32Array, count: number): number {
  const anew = new Int32Array(count).fill(-1);
  let next = 0;
  for (let i = 0; i < of.length; i++) {
    const p = of[i] ?? -1;
    if (p < 0) continue;
    if (anew[p] === -1) anew[p] = next++;
    of[i] = anew[p] ?? -1;
  }
  return next;
}

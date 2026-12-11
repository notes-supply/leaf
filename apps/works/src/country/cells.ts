// The world's squares as the page holds them: the lattice of `REGION` tiles the regions are made on
// (`@sequoia-leaf/world/regions`), the made ones, the wild land round them (`wildLand`) and the window of two by two
// squares the card holds close in. Nothing here touches the document: the page and its workers read it alike.
import { REGION, type XY } from "@sequoia-leaf/world/regions";

/** A box of world tiles. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export const cellKey = (c: XY): string => `${c[0]},${c[1]}`;
export const cellOf = (x: number, y: number): XY => [Math.floor(x / REGION), Math.floor(y / REGION)];

/** The box round a list of squares. */
export function boxOfCells(cells: readonly XY[]): Box {
  const xs = cells.map((c) => c[0]);
  const ys = cells.map((c) => c[1]);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  return {
    x: x0 * REGION,
    y: y0 * REGION,
    w: (Math.max(...xs) - x0 + 1) * REGION,
    h: (Math.max(...ys) - y0 + 1) * REGION,
  };
}

/** Squares a side of wild land round the made box the page draws: far enough that the haze is whole past them. */
export const WILD_RING = 1;

/** What the page draws: the made box and the wild land round it. Past it is all haze. */
export const extentOf = (made: Box): Box => ({
  x: made.x - WILD_RING * REGION,
  y: made.y - WILD_RING * REGION,
  w: made.w + 2 * WILD_RING * REGION,
  h: made.h + 2 * WILD_RING * REGION,
});

/** The squares of a box that meet another box. */
export function cellsIn(box: Box, within: Box = box): XY[] {
  const [x0, y0] = cellOf(Math.max(box.x, within.x), Math.max(box.y, within.y));
  const [x1, y1] = cellOf(
    Math.min(box.x + box.w, within.x + within.w) - 1e-6,
    Math.min(box.y + box.h, within.y + within.h) - 1e-6,
  );
  const out: XY[] = [];
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) out.push([cx, cy]);
  return out;
}

/**
 * The window the card holds close in: two by two squares (`SIZE` tiles a side), its north-west one `at`. Each square
 * lies in the card's textures at its place in a 2 by 2 that repeats over the world (`slotOf`), so the window moves a
 * square at a time without anything already sent moving, and the first region (the four squares from the world's
 * corner) is sent as it always was.
 */
export const slotOf = (c: XY): number => (c[0] & 1) + 2 * (c[1] & 1);

/** Whether the window with its north-west square at `at` holds square `c`. */
export const inWindow = (at: XY, c: XY): boolean =>
  c[0] >= at[0] && c[1] >= at[1] && c[0] <= at[0] + 1 && c[1] <= at[1] + 1;

/**
 * The window for a view (`view`, with `margin` tiles round it): the one it had while that still holds the view, else
 * the two by two squares whose middle is nearest the view's. A view up to a square across always fits one.
 */
export function windowFor(had: XY | null, view: Box, margin: number): XY {
  const holds = (at: XY): boolean =>
    view.x - margin >= at[0] * REGION &&
    view.y - margin >= at[1] * REGION &&
    view.x + view.w + margin <= (at[0] + 2) * REGION &&
    view.y + view.h + margin <= (at[1] + 2) * REGION;
  if (had !== null && holds(had)) return had;
  return [Math.round((view.x + view.w / 2) / REGION) - 1, Math.round((view.y + view.h / 2) / REGION) - 1];
}

/** Whether the window holds the whole of a view. */
export const windowHolds = (at: XY, view: Box): boolean =>
  view.x >= at[0] * REGION &&
  view.y >= at[1] * REGION &&
  view.x + view.w <= (at[0] + 2) * REGION &&
  view.y + view.h <= (at[1] + 2) * REGION;

/** Tiles a cell of the haze (`country-wild.worker.ts`), read between cells. */
export const HAZE_CELL = 32;

/** Tiles a cell of wild land stands for (`wildLand`): its ground and heights a cell every `WILD_STEP` tiles. */
export const WILD_STEP = 8;

/** A hash of three whole numbers, 0 to 1. */
function hash3(x: number, y: number, s: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b9);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Value noise at world point (x, y) over a lattice `scale` tiles a side, -0.5 to 0.5. */
function wobble(x: number, y: number, scale: number, s: number): number {
  const [fx, fy] = [x / scale, y / scale];
  const [i, j] = [Math.floor(fx), Math.floor(fy)];
  const [u, v] = [fx - i, fy - j];
  const [a, b] = [u * u * (3 - 2 * u), v * v * (3 - 2 * v)];
  const top = hash3(i, j, s) * (1 - a) + hash3(i + 1, j, s) * a;
  const bottom = hash3(i, j + 1, s) * (1 - a) + hash3(i + 1, j + 1, s) * a;
  return top * (1 - b) + bottom * b - 0.5;
}

/**
 * A wild square's ground a byte a tile, from its cells every `step` tiles (`wildLand`, `n` a side): each tile takes the
 * cell a little way off, by a warp of the place alone, so the cells' edges wander as the land's own do and no grid
 * shows close in. The warp fades out towards the square's edges, so no tile reads past its square.
 */
export function wildTiles(cell: XY, n: number, ground: Uint8Array): Uint8Array {
  const step = REGION / n;
  const out = new Uint8Array(REGION * REGION);
  const [ax, ay] = [cell[0] * REGION, cell[1] * REGION];
  // The warp on a coarse lattice (a value every 4 tiles), read between: it never changes faster than that.
  const q = REGION / 4 + 1;
  const [wx, wy] = [new Float32Array(q * q), new Float32Array(q * q)];
  for (let j = 0; j < q; j++)
    for (let i = 0; i < q; i++) {
      const [x, y] = [ax + i * 4, ay + j * 4];
      const edge = Math.min(i * 4, j * 4, REGION - i * 4, REGION - j * 4);
      const k = step * 0.9 * Math.min(1, edge / (2 * step));
      wx[j * q + i] = k * (wobble(x, y, step * 2.5, 701) + 0.5 * wobble(x, y, step * 1.1, 703));
      wy[j * q + i] = k * (wobble(x, y, step * 2.5, 702) + 0.5 * wobble(x, y, step * 1.1, 704));
    }
  for (let ty = 0; ty < REGION; ty++) {
    const [j, v] = [ty >> 2, (ty & 3) / 4];
    for (let tx = 0; tx < REGION; tx++) {
      const [i, u] = [tx >> 2, (tx & 3) / 4];
      const at = j * q + i;
      const lerp = (f: Float32Array): number =>
        ((f[at] ?? 0) * (1 - u) + (f[at + 1] ?? 0) * u) * (1 - v) +
        ((f[at + q] ?? 0) * (1 - u) + (f[at + q + 1] ?? 0) * u) * v;
      const sx = Math.min(n - 1, Math.max(0, Math.floor((tx + 0.5 + lerp(wx)) / step)));
      const sy = Math.min(n - 1, Math.max(0, Math.floor((ty + 0.5 + lerp(wy)) / step)));
      out[ty * REGION + tx] = ground[sy * n + sx] ?? 0;
    }
  }
  return out;
}

/** Heights a byte a texel (`HEIGHT_STEP` tiles, 0 to 255) from a wild square's (0 to 1, `n` a side), read between. */
export function wildHeights(n: number, height: Float32Array, q: number): Uint8Array {
  const out = new Uint8Array(q * q);
  const k = n / q;
  const at = (i: number, j: number): number =>
    height[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))] ?? 0;
  for (let j = 0; j < q; j++)
    for (let i = 0; i < q; i++) {
      const [fx, fy] = [(i + 0.5) * k - 0.5, (j + 0.5) * k - 0.5];
      const [i0, j0] = [Math.floor(fx), Math.floor(fy)];
      const [u, v] = [fx - i0, fy - j0];
      const h =
        (at(i0, j0) * (1 - u) + at(i0 + 1, j0) * u) * (1 - v) + (at(i0, j0 + 1) * (1 - u) + at(i0 + 1, j0 + 1) * u) * v;
      out[j * q + i] = Math.round(Math.min(1, Math.max(0, h)) * 255);
    }
  return out;
}

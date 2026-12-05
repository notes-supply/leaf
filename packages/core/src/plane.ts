/**
 * Points, boxes and repeatable noise on a flat plane: what the town's map works out its ground
 * with, and the pages draw with. A module of its own, with nothing of the page in it, so that the
 * rules and Leaf can use them too.
 *
 * The country's land (`packages/land`) is made of `hashU`, `hash` and `vnoise` too: a change to any
 * of them changes the land, which the land's pins catch (`test/alone.test.ts` in every check, and
 * `bun run pins` there). They use whole-number arithmetic, sums and products only, which every
 * engine does alike to the last digit (`packages/land/test/exact.test.ts` reads this file).
 */

export interface Pt {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** A whole number in [0, 2^32) that is always the same for the same place: the bits `hash` is made of. */
export function hashU(x: number, y: number, seed = 0): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h >>> 0;
}

/** A number in [0, 1) that is always the same for the same place. */
export function hash(x: number, y: number, seed = 0): number {
  return hashU(x, y, seed) / 4294967296;
}

/** Smooth noise in [0, 1): soft blotches about one unit across. */
export function vnoise(x: number, y: number, seed = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi, seed);
  const b = hash(xi + 1, yi, seed);
  const c = hash(xi, yi + 1, seed);
  const d = hash(xi + 1, yi + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

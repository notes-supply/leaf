/**
 * Numbers that are always the same for the same place and seed: the land and the layout are made of
 * these and of nothing else, so a world and a page that share a seed share a region. Everything here
 * is 32-bit whole-number arithmetic, sums, products, quotients and square roots, which every engine
 * does alike to the last digit. `Math.sin`, `cos`, `atan2`, `hypot`, `pow`, `exp` and `log` are not
 * done alike, so nothing that decides the land or the layout uses them (`test/exact.test.ts` reads
 * the source): `sine` and `cosine` here are made of sums and products. The hashes and the noise
 * the rest is made of are Leaf's own (`packages/core/src/plane.ts`), the same arithmetic as
 * Outworks' `noise.ts` had.
 */
import { hash, hashU, vnoise } from "@sequoia-leaf/core/plane.ts";

export { hash, hashU, vnoise };

/**
 * The most `vnoise` is anywhere in a box of its plane (`x0`, `y0` to `x1`, `y1`, both in it), a
 * hair over: inside one square of its lattice the noise is drawn straight between the square's four
 * corners each way (along an eased step, which only ever rises), so over any box within a square it
 * is highest at one of the box's corners; a box that lies over several squares is highest at a
 * corner of one of the pieces the lattice cuts it into.
 */
export function vnoiseMost(x0: number, y0: number, x1: number, y1: number, seed: number): number {
  let most = 0;
  for (let y = y0; ; y = Math.min(y1, Math.floor(y) + 1)) {
    for (let x = x0; ; x = Math.min(x1, Math.floor(x) + 1)) {
      most = Math.max(most, vnoise(x, y, seed));
      if (x >= x1) break;
    }
    if (y >= y1) break;
  }
  // Sums of products are not exact: a hair's room, far more than they are ever out by.
  return most + 1e-9;
}

/** Along x and along y, into `out` (its exact slope). */
export function vnoiseSlope(x: number, y: number, seed: number, out: { gx: number; gy: number }): void {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const [dsx, dsy] = [6 * fx * (1 - fx), 6 * fy * (1 - fy)];
  const a = hash(xi, yi, seed);
  const b = hash(xi + 1, yi, seed);
  const c = hash(xi, yi + 1, seed);
  const d = hash(xi + 1, yi + 1, seed);
  out.gx = (b - a + (a - b - c + d) * sy) * dsx;
  out.gy = (c - a + (a - b - c + d) * sx) * dsy;
}

/** In [0, 1): blotches with ragged edges. */
export function rough(x: number, y: number, seed: number): number {
  return vnoise(x, y, seed) * 0.75 + vnoise(x * 3.1 + 17, y * 3.1 - 9, seed + 1) * 0.25;
}

export const unit = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** 0 below `a`, 1 above `b`, and an eased step between. */
export function ramp(v: number, a: number, b: number): number {
  const t = unit((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}

const TURN = Math.PI * 2;

/** The sine of an angle in radians, from a polynomial: within a millionth of the true value, and the same on every engine. */
export function sine(a: number): number {
  const x = a - TURN * Math.round(a / TURN);
  // Folded into the quarter turn either side of zero, where the series is short.
  const q = x > Math.PI / 2 ? Math.PI - x : x < -Math.PI / 2 ? -Math.PI - x : x;
  const q2 = q * q;
  return q * (1 - (q2 / 6) * (1 - (q2 / 20) * (1 - (q2 / 42) * (1 - (q2 / 72) * (1 - q2 / 110)))));
}

/** As `sine` makes it. */
export const cosine = (a: number): number => sine(a + Math.PI / 2);

/**
 * The way from the origin to a point (`x`, `y`), in radians from -π to π, as `Math.atan2(y, x)`
 * gives it, by sums and products alone (within two hundred-thousandths), so that it is the same on
 * every engine.
 */
export function bearing(y: number, x: number): number {
  if (x === 0 && y === 0) return 0;
  const [ax, ay] = [Math.abs(x), Math.abs(y)];
  const a = ax >= ay ? ay / ax : ax / ay;
  const s = a * a;
  let r = a * (0.999866 + s * (-0.3302995 + s * (0.180141 + s * (-0.085133 + s * 0.0208351))));
  if (ay > ax) r = Math.PI / 2 - r;
  if (x < 0) r = Math.PI - r;
  return y < 0 ? -r : r;
}

/** How far apart two points are: the square root of the sum of squares, which every engine does alike (`Math.hypot` does not). */
export const apart = (dx: number, dy: number): number => Math.sqrt(dx * dx + dy * dy);

/** A number for a word, the same everywhere (FNV-1a): a seed of its own for each thing the content names. */
export function wordSeed(word: string): number {
  let h = 2166136261;
  for (let i = 0; i < word.length; i++) h = Math.imul(h ^ word.charCodeAt(i), 16777619);
  return (h >>> 0) % 1_000_003;
}

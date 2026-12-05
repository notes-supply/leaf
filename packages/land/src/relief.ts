/**
 * The height of the land: one number a place, from the seed alone, with the sea's level at 0 and the
 * highest tops near 1. It is made in three sizes, as land is:
 *
 * - `broad`: the shape of the country, nothing smaller than a few hundred tiles. The land rises
 *   gently from the coast to a low middle, with hills that grow further out and mountain massifs
 *   from about 5,000 tiles out; the coast is drawn in and out by bays and headlands. This is what
 *   the rivers are worked out on (`waters.ts`).
 * - `middling`: hills and hollows a few hundred tiles across, gentler near the middle.
 * - `detail`: the small rise and fall of the ground, rougher where the land is high.
 *
 * Near the middle, where the town stands, the land is calm; further out it is wilder and higher.
 */
import { apart, ramp, rough, vnoise, vnoiseMost, vnoiseSlope } from "./noise.ts";

export const REGION = 65536;
/** Tiles. */
export const MID = REGION / 2;
/** Tiles from the middle on average: the land is about three quarters of the region across. */
const COAST = 24_000;
/** One level of height: the banks and terraces the page draws, and the steps rock faces are cut at. */
export const STEP = 0.02;

/** Tiles. */
export const fromMiddle = (x: number, y: number): number => apart(x - MID, y - MID);

/** In (-1, 1). */
const signed = (x: number, y: number, seed: number): number => vnoise(x, y, seed) * 2 - 1;

/** Below 0 out at sea. */
function inland(x: number, y: number, r: number, seed: number): number {
  const reach =
    COAST * (1 + signed(x / 11000, y / 11000, seed + 1) * 0.22 + signed(x / 2600, y / 2600, seed + 2) * 0.08);
  return reach - r;
}

/**
 * How far out at sea of the broad coast a place lies, at least, for `outAtSea` to say so, in tiles.
 * Out there the broad height is the coast's fall and its bays' and headlands' rise and nothing
 * else (`broad`: no hills within 300 tiles of the coast's line, no mountains within 800), so it is
 * at most 0.02 - 150 * 0.0005 + 0.021, which is 0.034 below the sea.
 */
const SEA_OUT = 150;
/** The most the broad height is anywhere `outAtSea` says is out at sea (`SEA_OUT`): this far below the sea's level, and more. */
export const SEA_UNDER = 0.03;

/**
 * Whether every place of a box of tiles (`x0`, `y0` to `x1`, `y1`, both in it) surely lies
 * `SEA_OUT` tiles or more out at sea of the broad coast, so that the broad height is `SEA_UNDER`
 * below the sea or lower everywhere in it. Judged by the coast's line alone, never place by
 * place: the coast reaches no further anywhere in the box than its two noises' most there
 * (`vnoiseMost`) take it, and no place of the box is nearer the region's middle than the box is.
 * Cheap, and never wrong where it says yes; near the coast it says no.
 */
export function outAtSea(x0: number, y0: number, x1: number, y1: number, seed: number): boolean {
  const wide = vnoiseMost(x0 / 11000, y0 / 11000, x1 / 11000, y1 / 11000, seed + 1) * 2 - 1;
  const fine = vnoiseMost(x0 / 2600, y0 / 2600, x1 / 2600, y1 / 2600, seed + 2) * 2 - 1;
  const reach = COAST * (1 + wide * 0.22 + fine * 0.08);
  const near = apart(Math.max(x0 - MID, 0, MID - x1), Math.max(y0 - MID, 0, MID - y1));
  return reach - near <= -SEA_OUT;
}

/** The mountains at a place: ridges in massifs, none near the middle or the coast. */
function mountains(x: number, y: number, r: number, c: number, seed: number): number {
  const massif = ramp(vnoise(x / 7000, y / 7000, seed + 6), 0.36, 0.6) * ramp(r, 4500, 12000) * ramp(c, 800, 4000);
  if (massif <= 0) return 0;
  // The massif rises as a whole, and its ridges and peaks stand on it.
  const ridge = 1 - Math.abs(signed(x / 2600 + vnoise(x / 1300, y / 1300, seed + 12) * 0.8, y / 2600, seed + 4));
  const fine = 1 - Math.abs(signed(x / 850, y / 850, seed + 5));
  return massif * (0.3 + ridge * (ridge * 0.42 + fine * 0.22));
}

/** The broad height at a place: the coast's rise, the hills and the mountains. */
export function broad(x: number, y: number, seed: number): number {
  const r = fromMiddle(x, y);
  const c = inland(x, y, r, seed);
  const rise = c > 0 ? 0.02 + (0.09 * Math.min(c, 6000)) / 6000 + (0.04 * c) / COAST : 0.02 + c * 0.0005;
  // Near the coast the ground is drawn in and out, into bays and headlands.
  const shore =
    (1 - ramp(c, 1500, 5000)) *
    (signed(x / 700, y / 700, seed + 7) * 0.016 + signed(x / 180, y / 180, seed + 8) * 0.005);
  const hills = (0.012 + 0.1 * ramp(r, 1500, 9000)) * (rough(x / 900, y / 900, seed + 3) * 2 - 1) * ramp(c, 300, 2500);
  return rise + shore + hills + mountains(x, y, r, c, seed);
}

/** The middling hills and hollows at a place whose broad height is `b`: what the land adds to it, every few tiles, and draws straight between. */
export function hollows(x: number, y: number, b: number, seed: number): number {
  return (
    (0.006 + 0.018 * ramp(fromMiddle(x, y), 1000, 6000)) * signed(x / 260, y / 260, seed + 9) * ramp(b, 0.005, 0.03)
  );
}

/** The height of a tile before any river carves it, from its smooth height `sm` and how far inside a lake's squares it is: the small rise and fall calmed under a lake. */
export const groundAt = (x: number, y: number, sm: number, inside: number, seed: number): number =>
  sm + detail(x, y, sm, seed) * (1 - 0.85 * inside);

/** How the small rise and fall of the ground changes at a place, a tile east and a tile south, into `out`: `detail`'s slope, its roughness by height taken as even. */
export function detailSlope(x: number, y: number, high: number, seed: number, out: { gx: number; gy: number }): void {
  const wild = 1 + ramp(high, 0.15, 0.5) * 2.5;
  vnoiseSlope(x / 48, y / 48, seed + 10, out);
  const [ax, ay] = [out.gx, out.gy];
  vnoiseSlope(x / 13, y / 13, seed + 11, out);
  out.gx = ((ax * 2 * 0.005) / 48 + (out.gx * 2 * 0.0015) / 13) * wild;
  out.gy = ((ay * 2 * 0.005) / 48 + (out.gy * 2 * 0.0015) / 13) * wild;
}

/** How the ground rises and falls at a place by its broader small swell, a few tens of tiles across, -1 to 1: where it is highest and lowest near by (the first of `detail`'s two noises). */
export const rise = (x: number, y: number, seed: number): number => signed(x / 48, y / 48, seed + 10);

/** The small rise and fall of the ground at a tile, rougher on high ground. */
export function detail(x: number, y: number, high: number, seed: number): number {
  const wild = 1 + ramp(high, 0.15, 0.5) * 2.5;
  return (signed(x / 48, y / 48, seed + 10) * 0.005 + signed(x / 13, y / 13, seed + 11) * 0.0015) * wild;
}

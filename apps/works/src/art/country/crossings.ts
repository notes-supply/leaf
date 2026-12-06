/**
 * Where a road crosses water: a plank bridge (boards laid across the way it runs, a rail along each
 * side over the water), and a ford (a bar of gravel as wide as the road, with a lip of pale shallow
 * water along the river, in the greys and the pale water the Works' own fords are stepped in,
 * `art/ground.ts`).
 */

import { hash, vnoise } from "@sequoia-leaf/kit/util.ts";

import { at, G, P } from "./looks.ts";
import type { Patch } from "./patch.ts";
import type { Shapes } from "./shapes.ts";

const tileOf = (v: number): number => Math.floor(v / 16);

/** A pixel of a plank bridge; `tp` its own tile. */
export function planks(p: Patch, x: number, y: number, tp: number): number {
  const across = p.across[tp] === 1;
  const along = across ? x : y;
  const over = across ? y : x;
  const sx = across ? 0 : 2;
  const sy = across ? 2 : 0;
  const deck = (lx: number, ly: number): boolean => {
    const look = p.lookOf(tileOf(lx), tileOf(ly));
    return look === G.road || look === G.shallows;
  };
  if (!deck(x + sx, y + sy) || !deck(x - sx, y - sy)) return at(P.bark, (along & 7) < 2 ? 0 : 3);
  if ((along & 3) < 1) return at(P.bark, 1);
  return at(P.bark, hash(along >> 2, over >> 3, 27) > 0.85 ? 3 : 2);
}

/**
 * A pixel of a ford, at (`x`, `y`) on the ford tile `tp`, its edge wandered to (`jx`, `jy`): a bar of
 * gravel the road's width across the water, pebbles of two greys with the water showing between them
 * here and there, ripples crossing it, and a lip of pale shallow water where it meets the river.
 */
export function ford(p: Patch, s: Shapes, x: number, y: number, jx: number, jy: number): number {
  const watery = (lx: number, ly: number): boolean => {
    const i = s.pick(lx, ly);
    const look = p.look[i];
    return look === G.water || look === G.shallows;
  };
  if (watery(jx - 2, jy) || watery(jx + 2, jy) || watery(jx, jy - 2) || watery(jx, jy + 2)) return at(P.water, 3);
  if (vnoise(x / 6, y / 5, 27) > 0.8) return at(P.water, hash(x >> 2, y, 26) > 0.7 ? 3 : 2);
  const pebble = hash(x >> 1, y >> 1, 28);
  if (pebble > 0.9) return at(P.stone, 3);
  if (pebble < 0.12) return at(P.stone, 0);
  return at(P.stone, pebble > 0.55 ? 2 : 1);
}

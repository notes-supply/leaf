/**
 * The looks of line grades IV to IX, one pixel at a time, as the owner approved them (round 9): each
 * is a picture of a straight running east, `u` along the run (where a thing on it goes), `v` across
 * it from the top (2 the lit rail, 3 to 12 the bed, 13 the shaded rail) and `s` the march step. The
 * painter (`belts.ts`) works out `u` and `v` for every pixel of every arm shape, so a bend, a
 * three-way or a crossing wears the same look, its centre features following the run, and says where
 * the grade's arrow is (`arrow`). Things that move use `s`; rivets, insulators, marker lights and
 * ticks are fixed to the tile.
 *
 * Two details of round 9 stand still: the chain of grade IV and the tread of grade VI. Each is a
 * pattern 4 pixels long, and at its grade's march (2 pixels a frame or more at 60 frames a second)
 * it flickers or seems to run backwards.
 */
import { BARK, CREAM, GOLD, INK, WATER } from "@sequoia-leaf/kit/palette.ts";

import { BEAM, CLAY, HULL, IRON, LILAC } from "./pal.ts";

/** Whether the grade's arrow covers this pixel, `at` pixels behind the arrow's own place. */
export type Arrow = (at?: number) => boolean;
/** A look: the colour of a pixel of a line, by where it is along (`u`) and across (`v`) the run, at march step `s`. */
export type Look = (u: number, v: number, s: number, arrow: Arrow) => string;

const mod = (a: number, n: number): number => ((a % n) + n) % n;
/** A pixel of a rail (`v` 2 or 13), lit on top, with a stud every 8 pixels at `at`: `stud` and `plain` as [top, bottom]. */
const rail = (
  u: number,
  v: number,
  at: number,
  stud: readonly [string, string],
  plain: readonly [string, string],
): string => (u % 8 === at ? stud : plain)[v === 2 ? 0 : 1];

/** IV, geared: riveted brass rails, grade III's dark iron, a brass chain in a black groove. */
function geared(u: number, v: number, s: number, arrow: Arrow): string {
  if (v === 2 || v === 13) return rail(u, v, 3, [GOLD[2], GOLD[1]], [GOLD[1], GOLD[0]]);
  if (arrow()) return GOLD[2];
  if (v === 6 || v === 9) return INK;
  // The chain stands still: see above.
  if (v === 7 || v === 8) return mod(u, 4) < 2 ? (v === 7 ? GOLD[2] : GOLD[0]) : INK;
  if (v === 3) return IRON[0];
  if (v === 12) return IRON[2];
  return mod(u - s, 8) === 0 ? IRON[0] : IRON[1];
}

/** V, brass-bound: wide riveted rails, raised brass bands on a black bed. */
function bound(u: number, v: number, s: number, arrow: Arrow): string {
  if (v === 2) return GOLD[2];
  if (v === 13) return GOLD[0];
  if (v === 3 || v === 12) return u % 8 === 4 ? GOLD[0] : GOLD[1];
  if (arrow()) return CREAM;
  const k = mod(u - s, 8);
  if (k === 0) return v === 4 ? GOLD[2] : GOLD[1];
  if (k === 1) return BARK[1];
  if (v === 4) return INK;
  return v === 11 ? IRON[1] : IRON[0];
}

/** VI, electric: copper insulators, glowing conductors with a spark each, a fine tread. */
function electric(u: number, v: number, s: number, arrow: Arrow): string {
  if (v === 2 || v === 13) return rail(u, v, 0, [CLAY[2], CLAY[1]], [IRON[4], IRON[3]]);
  if (v === 3 || v === 12) {
    const k = mod(u - 2 * s, 16);
    return k === 0 ? WATER[3] : k === 15 ? WATER[2] : WATER[1];
  }
  if (v === 4 || v === 11) return WATER[0];
  if (arrow()) return WATER[3];
  // The tread stands still: see above.
  return mod(u, 4) === 0 && v % 2 === 0 ? IRON[1] : IRON[0];
}

/** VII, hull: pale bevelled plates, a cyan light at each seam, a bold arrow clear of the seams. */
function hull(u: number, v: number, s: number, arrow: Arrow): string {
  if (v === 2) return HULL[4];
  if (v === 13) return HULL[2];
  const k = mod(u - s, 8);
  if (v === 3 || v === 12) return k === 0 ? BEAM[0] : HULL[0];
  if (arrow(2)) return BEAM[0];
  if (arrow(3) || arrow(4)) return HULL[0];
  if (k === 0) return HULL[0];
  if (k === 1 || v === 4) return HULL[4];
  return k === 7 || v === 11 ? HULL[2] : HULL[3];
}

/** The light line of grade VIII and the beam of grade IX: a bright dash travelling at twice the march. */
const dash = (u: number, s: number, bright: string, edge: string, rest: string): string => {
  const k = mod(u - 2 * s, 16);
  return k < 4 ? bright : k < 6 ? edge : rest;
};

/** VIII, Star track: lit top edge, lilac marker lights, a glowing line of light. */
function star(u: number, v: number, s: number, arrow: Arrow): string {
  if (v === 2) return HULL[4];
  if (v === 13) return HULL[2];
  if (v === 3 || v === 12) return u % 8 === 4 ? LILAC[4] : HULL[0];
  if (arrow()) return HULL[0];
  if (v === 7 || v === 8) return dash(u, s, HULL[4], LILAC[4], LILAC[2]);
  if (v === 6 || v === 9) return LILAC[4];
  if (v === 4) return HULL[4];
  return v === 11 ? HULL[2] : HULL[3];
}

/** IX's glass channel (`v` 6 to 9): the beam, and a faint reflection above it. */
function channel(u: number, v: number, s: number, arrow: Arrow): string {
  if (arrow()) return HULL[4];
  if (v === 7 || v === 8) return dash(u, s, BEAM[1], BEAM[0], WATER[2]);
  return v === 6 && mod(u - s, 16) < 3 ? HULL[1] : HULL[0];
}

/** IX, clinical white: a thick white slab, cyan ticks, a beam under glass. */
function clinical(u: number, v: number, s: number, arrow: Arrow): string {
  if (v === 2 || v === 3) return HULL[4];
  if (v === 12) return HULL[2];
  if (v === 13) return HULL[3];
  if (v >= 6 && v <= 9) return channel(u, v, s, arrow);
  if ((v === 4 || v === 11) && u % 8 === 0) return BEAM[0];
  return v === 5 ? HULL[3] : HULL[4];
}

/** The looks of grades IV to IX, in order. */
export const LINE_LOOKS: readonly Look[] = [geared, bound, electric, hull, star, clinical];

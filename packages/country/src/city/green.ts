/** The old trees either side of the fork, in pixels from the lobby landing. */
import { PLACES } from "@sequoia-leaf/core/places.ts";
import { REDWOOD, type Shop, WEST_GATE } from "@sequoia-leaf/world/city";
const greenX = (REDWOOD.x - WEST_GATE.x) * 16;
const greenY = (REDWOOD.y - WEST_GATE.y) * 16;
/** Keep a hanging sign clear of the inn's lime tree and the tailor's side door. */
export const signOffset = (lot: Shop) => PLACES[lot.use].sign.offset;
export const board = [-44, 14] as const;
export const trees = [
  [-98, -65, 51],
  [-112, -94, 29],
  [-125, -189, 38],
  [91, -60, 40],
  [123, -173, 55],
  [110, -107, 40],
  [-85, 51, 43],
  [-15, 103, 55],
  [-109, 63, 34],
  [72, 133, 39],
  [84, 99, 34],
  [237, 114, 55],
  [235, -5, 31],
  [-290, 20, 45],
  [-282, 141, 56],
  [84, -196, 56],
  [109, -235, 49],
  [-120, -186, 62],
  [greenX - 315, greenY - 27, 45],
  [greenX - 294, greenY - 4, 38],
  [greenX - 145, greenY - 8, 43],
  [greenX - 173, greenY + 35, 28],
  [greenX + 161, greenY - 24, 53],
  [greenX + 196, greenY - 43, 38],
  [greenX + 69, greenY + 31, 28],
  [greenX - 76, greenY + 39, 31],
  [greenX + 232, greenY + 124, 51],
  [greenX + 272, greenY + 104, 40],
  [greenX - 232, greenY + 100, 39],
  [greenX - 296, greenY + 84, 37],
  [greenX - 319, greenY + 121, 50],
  [greenX - 101, greenY - 235, 47],
  [greenX + 104, greenY - 212, 50],
  [greenX - 311, greenY - 139, 55],
  [greenX - 340, greenY - 91, 39],
  [greenX + 222, greenY - 55, 53],
  [greenX + 322, greenY - 33, 55],
  [greenX + 266, greenY - 2, 39],
  [greenX - 257, greenY - 16, 45],
  [greenX - 223, greenY - 57, 34],
  [greenX + 214, greenY + 39, 31],
  [greenX + 28, greenY + 127, 35],
  [greenX - 36, greenY + 137, 29],
] as const;
export const lamps = [
  [-45, -40],
  [90, 62],
  [-146, 75],
  [261, 38],
  [-256, 92],
  [34, 149],
  [greenX - 120, greenY + 40],
  [greenX + 105, greenY + 50],
  [greenX + 36, greenY - 136],
  [greenX - 45, greenY - 110],
  [greenX - 249, greenY - 65],
  [greenX + 279, greenY - 56],
  [greenX + 203, greenY + 113],
  [greenX - 274, greenY + 109],
  [greenX - 72, greenY + 171],
] as const;
export const benches = [
  [-118, 97],
  [71, -4],
  [217, 67],
  [greenX - 103, greenY + 50],
  [greenX + 132, greenY + 40],
  [greenX + 76, greenY - 59],
] as const;
export const well = [43, -18] as const;
/** The leaves overhang the lane. Only a trunk or a stone foot blocks the walk. */
export function underfoot(x: number, y: number, margin = 0): boolean {
  const u = x - WEST_GATE.x * 16,
    v = y - WEST_GATE.y * 16;
  if (
    (u < -312 - margin || u > 270 + margin || v < -245 - margin || v > 156 + margin) &&
    (Math.abs(u - greenX) > 330 + margin || Math.abs(v - greenY) > 270 + margin)
  )
    return false;
  const by = ([px, py]: readonly [number, number, ...number[]], w: number, h: number) =>
    Math.abs(px - u) < w + margin && Math.abs(py - v) < h + margin;
  return (
    by(well, 11, 6) ||
    trees.some((p) => by(p, 4, 3)) ||
    lamps.some((p) => by(p, 2, 2)) ||
    benches.some((p) => by(p, 11, 4))
  );
}

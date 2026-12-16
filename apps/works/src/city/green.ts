/** The old trees either side of the fork, in pixels from the lobby landing. */
import { WEST_GATE } from "@sequoia-leaf/world/city";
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
] as const;
export const lamps = [
  [-45, -40],
  [90, 62],
  [-146, 75],
  [261, 38],
  [-256, 92],
  [34, 149],
] as const;
export const benches = [
  [-118, 97],
  [71, -4],
  [217, 67],
] as const;
export const well = [43, -18] as const;
/** The leaves overhang the lane. Only a trunk or a stone foot blocks the walk. */
export function underfoot(x: number, y: number): boolean {
  const u = x - WEST_GATE.x * 16,
    v = y - WEST_GATE.y * 16;
  if (u < -312 || u > 270 || v < -245 || v > 156) return false;
  const by = ([px, py]: readonly [number, number, ...number[]], w: number, h: number) =>
    Math.abs(px - u) < w && Math.abs(py - v) < h;
  return (
    by(well, 11, 6) ||
    trees.some((p) => by(p, 4, 3)) ||
    lamps.some((p) => by(p, 2, 2)) ||
    benches.some((p) => by(p, 11, 4))
  );
}

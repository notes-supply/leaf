/**
 * Where a pixel of a line tile is on its run, for the looks of grades IV to IX (`line-looks.ts`):
 * how far along the run it is (`u`, the way things travel), how far across from the run's top or
 * left edge (`v`: 2 and 13 the rails, 3 to 12 the bed), and whether the grade's arrow covers it. In
 * the middle of a tile a pixel belongs to the arm whose side it is nearest, so a bend's centre
 * features turn with it and a three-way's meet in the middle.
 */
import type { Dir } from "@sequoia-leaf/factory";

import type { Arrow, Look } from "./line-looks.ts";

/** How far along its own run a pixel is, counted the way things travel there. */
export const along = (x: number, y: number, way: number): number =>
  way === 0 ? x : way === 1 ? y : way === 2 ? 15 - x : 15 - y;

/** Whether a pixel, on the tile or past its edge, is bed. */
export type IsBed = (x: number, y: number) => boolean;
/**
 * How far across its run, going `way`, a pixel is: from the top for a run east or west, from the left
 * for one north or south, as on a straight. In the middle of a tile each pixel goes with its nearest
 * arm (`legAt`), so a bend's features meet on its diagonal and a three-way's in its middle.
 */
const across = (x: number, y: number, way: number): number => Math.min(12, Math.max(3, way % 2 === 0 ? y : x));

/** The chevron of a run going `way`, `at` pixels behind its place at march step `step`. */
export function chevron(x: number, y: number, way: number, step: number, at = 0): boolean {
  const off = Math.abs((way % 2 === 0 ? y : x) - 7.5);
  const k = (((along(x, y, way) - step - at) % 16) + 16) % 16;
  return off < 3 && (k === 2 - Math.floor(off) || (off < 1 && k === 3));
}

/** A tile's arms, as `beltTile` reads them: the side's arm (0 none, 1 in, 2 out, 3 shut). */
export type ArmOf = (side: number) => number;
/** The way things travel on an arm: in towards the middle, or out to its side. */
export const wayOf = (armOf: ArmOf, side: number): number => (armOf(side) === 1 ? (side + 2) % 4 : side);

/** The way things travel at a pixel of a tile's middle: that of the arm whose side it is nearest, out-arms first. */
export function legAt(armOf: ArmOf, main: Dir, x: number, y: number): number {
  const far = [15 - x, 15 - y, x, y];
  let best = -1;
  for (let side = 0; side < 4; side++) {
    const kind = armOf(side);
    if (kind !== 1 && kind !== 2) continue;
    const d = far[side] ?? 16;
    const was = far[best] ?? 16;
    if (best < 0 || d < was || (d === was && kind === 2)) best = side;
  }
  return best < 0 ? main : wayOf(armOf, best);
}

/**
 * A pixel of a rail next to the bed, in a look, along the tile: the top or left rail (2) where the
 * bed is below it or to its right, else the other (13); a corner's by which half of the tile it is in.
 */
export function railIn(look: Look, isBed: IsBed, x: number, y: number, step: number): string {
  const lengthwise = isBed(x, y - 1) || isBed(x, y + 1);
  const sideways = isBed(x - 1, y) || isBed(x + 1, y);
  const first = lengthwise ? isBed(x, y + 1) : sideways ? isBed(x + 1, y) : x + y < 15;
  return look(lengthwise ? x : y, first ? 2 : 13, step, () => false);
}

/** A pixel of the bed, in a look: `p` the arm it is on (4 the middle), the run's main way and the march step. */
export function bedIn(look: Look, armOf: ArmOf, main: Dir, p: number, x: number, y: number, step: number): string {
  const way = p === 4 ? legAt(armOf, main, x, y) : wayOf(armOf, p);
  // The arrow rides the main run, through the middle, as the first grades' chevron does.
  const runs = p === 4 || wayOf(armOf, p) === main;
  const arrowWay = p === 4 ? main : wayOf(armOf, p);
  const arrow: Arrow = (at = 0) => runs && chevron(x, y, arrowWay, step, at);
  return look(along(x, y, way), across(x, y, way), step, arrow);
}

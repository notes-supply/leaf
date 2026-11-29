/**
 * Tunnel hoods for the line grades past III, each in its run's era: the iron and brass hood of grade
 * III for grades IV and V (geared, brass-bound); steel with a blue light for VI (electric); and for VII
 * to IX the pale hull of the space-age grades, its light cyan (hull, clinical) or lilac (Star track).
 * Each is grade III's hood gone over (`recolour`), so its shape is the same at every grade.
 */
import { JOINER, SPLITTER } from "@sequoia-leaf/factory";
import { GOLD, GREEN, WATER } from "@sequoia-leaf/kit/palette.ts";
import { rgb } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { BEAM, HULL, IRON, LILAC, type Sprite } from "./pal.ts";

type Pairs = readonly (readonly [string, string])[];
const BRASS = [GOLD[0], GOLD[1], GOLD[2]] as const;
/** Grade III's iron as the hull's cool whites, a step paler, and its moss as hull. */
const PALE: Pairs = [
  [IRON[0], HULL[1]],
  [IRON[1], HULL[2]],
  [IRON[2], HULL[3]],
  [IRON[3], HULL[3]],
  [IRON[4], HULL[4]],
  [GREEN[3], HULL[2]],
];
/** Each lit tint's brass as its light only, for a splitter's or joiner's arrowheads. */
const lit = (light: readonly [string, string, string]): Pairs => BRASS.map((b, k) => [b, light[k] ?? b]);

/** The hoods past grade III's, as `hood` (`machines.ts`) indexes them from 4: electric, hull and cyan, hull and lilac. */
const LIGHTS: readonly Pairs[] = [
  lit([IRON[3], IRON[4], WATER[3]]),
  lit([HULL[0], BEAM[0], BEAM[1]]),
  lit([HULL[0], LILAC[3], LILAC[4]]),
];
export const HOOD_TINTS: readonly Pairs[] = [
  LIGHTS[0] ?? [],
  [...PALE, ...(LIGHTS[1] ?? [])],
  [...PALE, ...(LIGHTS[2] ?? [])],
];
/** Which of `HOOD_TINTS` a line grade's hood and arrowheads wear, by grade: none (-1) to grade V. */
export const TINT_OF: readonly number[] = [-1, -1, -1, -1, -1, -1, 0, 1, 2, 1];
/**
 * A tunnel's hood (`hood` in `machines.ts`), in its run's era: wood, wood and brass, iron and brass to
 * grade V, then the hoods of `HOOD_TINTS`: electric for VI, hull and cyan for VII and IX, hull and
 * lilac for VIII.
 */
export const hoodOf = (grade: number): number => [0, 0, 1, 2, 2, 2, 4, 5, 6, 5][grade] ?? 0;

const tops = new WeakMap<HTMLCanvasElement, (HTMLCanvasElement | undefined)[]>();
/**
 * A splitter's or joiner's arrowheads (`top`) at a grade: their brass as the grade's light from grade
 * VI on (`TINT_OF`), so they sit in the same era as the run under them; each copy made once.
 */
export function gradedTop(
  pic: HTMLCanvasElement | undefined,
  grade: number,
  kind: number = SPLITTER,
): HTMLCanvasElement | undefined {
  // A sorter's board holds a thing's picture, which keeps its own colours.
  const t = kind === SPLITTER || kind === JOINER ? (TINT_OF[grade] ?? -1) : -1;
  if (!pic || t < 0) return pic;
  const made = tops.get(pic) ?? [];
  tops.set(pic, made);
  const had = made[t];
  if (had) return had;
  const { c, g } = makeCanvas(pic.width, pic.height);
  g.drawImage(pic, 0, 0);
  recolour(g, LIGHTS[t] ?? []);
  made[t] = c;
  return c;
}

/** The hoods past grade III's, each side of each, from grade III's hood drawn by `hood`. */
export const lineHoods = (hood: (side: number, grade: number) => Sprite): Sprite[][] =>
  HOOD_TINTS.map((pairs) => [0, 1, 2, 3].map((side) => tintedHood(hood(side, 3), pairs)));

/** A hood gone over in one of `HOOD_TINTS`. */
export function tintedHood(s: Sprite, pairs: Pairs): Sprite {
  const g = s.c.getContext("2d");
  if (g) recolour(g, pairs);
  return s;
}

/** Every pixel of one colour turned to another, over the whole picture drawn so far: each pair once. */
export function recolour(g: Ctx, pairs: readonly (readonly [string, string])[]): void {
  const from = pairs.map(([f]) => rgb(f));
  const to = pairs.map(([, t]) => rgb(t));
  const { width: w, height: h } = g.canvas;
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const k = from.findIndex(([r, gg, b]) => d[i] === r && d[i + 1] === gg && d[i + 2] === b);
    const [r, gg, b] = to[k] ?? [];
    if (r === undefined || gg === undefined || b === undefined) continue;
    d[i] = r;
    d[i + 1] = gg;
    d[i + 2] = b;
  }
  g.putImageData(img, 0, 0);
}

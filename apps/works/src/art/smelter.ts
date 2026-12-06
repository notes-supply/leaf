/**
 * The scrap smelter's picture (tier 9): the breaker's cousin, two tiles by two, seen from above: the
 * same brick foot and iron hopper with a short chute at the left tile of its front, its way out; but
 * where the breaker has two toothed drums, a round clay crucible sits in the hopper, its metal glowing
 * while it smelts and a dark crust over it at rest, and a short iron stack stands at the back corner
 * away from the chute, for the smog it makes. Grade II wears copper rivets on the hopper's front, grade
 * III a copper band as well.
 */
import { kind, outsAs } from "@sequoia-leaf/factory";
import { GOLD } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "./belts.ts";
import { CLAY, IRON } from "./pal.ts";

const SMELTER = kind("smelter");
/** How far the picture reaches past its box on each side, for its chute, and above it, for its stack. */
export const PAD = 6;
export const TALL = 12;
const BOX = TILE * 2;

/** Its way out facing `d`: the tile of its box it leaves from, and the way. */
export function outOf(d: number): readonly [number, number, number] {
  const o = outsAs(SMELTER, d)[0];
  return o ? [o.dx, o.dy, o.way] : [1, 0, d];
}

/** Where the top of its stack is in its box, facing `d`: the back corner away from its way out, for its puff. */
export function stackTop(d: number): readonly [number, number] {
  const [tx] = outOf(d);
  return [tx === 0 ? BOX - 5 : 5, -TALL + 1];
}

/** The brick foot, three courses with their joints staggered, under the hopper. */
function foot(g: Ctx, x: number, bottom: number): void {
  R(g, x + 1, bottom - 7, BOX - 2, 7, CLAY[1]);
  for (let row = 0; row < 3; row++) {
    R(g, x + 1, bottom - 7 + row * 2 + 1, BOX - 2, 1, CLAY[0]);
    for (let bx = x + 2 + (row % 2) * 3; bx < x + BOX - 2; bx += 6) R(g, bx, bottom - 7 + row * 2, 1, 1, CLAY[0]);
  }
}

/** The hopper: its front wall with the grade's copper, its rim, its dark opening, and the crucible in it. */
function hopper(g: Ctx, x: number, top: number, bottom: number, grade: number, lit: number): void {
  R(g, x + 2, bottom - 13, BOX - 4, 6, IRON[2]);
  if (grade >= 3) R(g, x + 2, bottom - 11, BOX - 4, 1, CLAY[0]);
  if (grade >= 2) for (let rx = x + 4; rx < x + BOX - 4; rx += 5) R(g, rx, bottom - 10, 1, 1, CLAY[1]);
  R(g, x + 2, top, BOX - 4, bottom - 13 - top, IRON[4]);
  R(g, x + 4, top + 2, BOX - 8, bottom - 17 - top, IRON[3]);
  R(g, x + 6, top + 3, BOX - 12, bottom - 20 - top, IRON[0]);
  // The crucible: a clay pot seen from above, lit along its near lip, its metal in it.
  const [cx, cy] = [x + BOX / 2, top + (bottom - 13 - top) / 2 + 1];
  ell(g, cx, cy, 7, 5.5, CLAY[0]);
  ell(g, cx, cy - 0.5, 6, 4.5, CLAY[1]);
  ell(g, cx, cy, 4.5, 3.2, lit > 0 ? GOLD[0] : IRON[1]);
  if (lit > 0) R(g, cx - 2 + (lit === 1 ? 0 : 2), cy - 1, 2, 1, GOLD[1]);
  else R(g, cx - 2, cy - 1, 3, 1, CLAY[0]);
}

/** The stack at the back corner away from its way out: a short iron pipe with a cap. */
function stack(g: Ctx, x: number, top: number, d: number): void {
  const [u, v] = stackTop(d);
  R(g, x + u - 2, top + v + TALL, 4, TALL + 4, IRON[2]);
  R(g, x + u - 2, top + v + TALL, 1, TALL + 4, IRON[4]);
  R(g, x + u - 3, top + v + TALL - 1, 6, 2, IRON[3]);
}

/** The chute at the way out: on the out tile's side `way`, a short iron trough with a dark mouth, as the breaker's. */
function chute(g: Ctx, tx: number, ty: number, way: number): void {
  const along = way === 0 || way === 2;
  const [cx, cy, w, h] = along
    ? [way === 0 ? tx + 15 : tx - 5, ty + 4, 6, 7]
    : [tx + 4, way === 1 ? ty + 15 : ty - 5, 7, 6];
  R(g, cx, cy, w, h, IRON[1]);
  R(g, cx + 1, cy + 1, w - 2, h - 2, IRON[3]);
  R(g, cx + 2, cy + 2, w - 4, h - 4, IRON[0]);
}

/** The smelter facing `d` at a grade, its box at (PAD, PAD + TALL), its metal dark (0) or glowing in one of two flickers (1, 2). */
function picture(grade: number, d: number, lit: number): HTMLCanvasElement {
  const { c, g } = makeCanvas(BOX + PAD * 2, BOX + PAD * 2 + TALL);
  const [x, top, bottom] = [PAD, PAD + TALL - 6, PAD + TALL + BOX];
  stack(g, x, PAD, d);
  foot(g, x, bottom);
  hopper(g, x, top, bottom, grade, lit);
  const [ox, oy, way] = outOf(d);
  chute(g, x + ox * TILE, PAD + TALL + oy * TILE, way);
  return c;
}

/** The smelter for a button or a card, small: its hopper on the brick foot, its crucible glowing, its stack. */
export function smelterIcon(grade: number): HTMLCanvasElement {
  const { c, g } = makeCanvas(22, 22);
  R(g, 16, 0, 3, 8, IRON[2]);
  R(g, 16, 0, 1, 8, IRON[4]);
  R(g, 1, 17, 20, 5, CLAY[1]);
  R(g, 1, 19, 20, 1, CLAY[0]);
  R(g, 2, 5, 18, 12, IRON[4]);
  R(g, 4, 7, 14, 9, IRON[0]);
  ell(g, 11, 11.5, 5, 3.6, CLAY[1]);
  ell(g, 11, 11.5, 3.4, 2.4, GOLD[0]);
  R(g, 10, 11, 2, 1, GOLD[1]);
  R(g, 19, 9, 3, 3, IRON[3]);
  if (grade >= 2) R(g, 2, 16, 18, 1, CLAY[0]);
  return c;
}

/** Each picture, made once: by grade, way and glow. */
const pictures = new Map<string, HTMLCanvasElement>();
export function smelterOf(grade: number, d: number, lit: number): HTMLCanvasElement {
  const key = `${grade}:${d & 3}:${lit}`;
  const had = pictures.get(key);
  if (had) return had;
  const made = picture(grade, d & 3, lit);
  pictures.set(key, made);
  return made;
}

/** Where the chute's mouth is in the yard's pixels from its box's corner, facing `d`: where a thing stopped there is shown. */
export function mouthOf(x: number, top: number, d: number): readonly [number, number] {
  const [ox, oy, way] = outOf(d);
  const tx = x + ox * TILE + TILE / 2;
  const ty = top + oy * TILE + TILE / 2;
  return [tx + (way === 0 ? 10 : way === 2 ? -10 : 0), ty + (way === 1 ? 10 : way === 3 ? -10 : 0)];
}

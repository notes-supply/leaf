/**
 * The blast furnace's picture (tier 9): a tall round stack of dark firebrick, banded with iron and a
 * little narrower at its top, on a square brick hearth over three tiles by three, seen from above and a
 * little in front as the still is. An iron pipe comes down from its throat to the hearth. Its two ways
 * out are on its front's tiles: the metal's a clay runner, the slag's an iron notch. While it works
 * the hearth's mouth is lit, the runner glows and the throat is lit from inside; stopped because a
 * thing cannot leave, that way is stopped with a dark plug and the fire dims. Grade II wears a brass
 * band on its hearth; grade III a copper ring round its throat as well.
 */
import { kind, outsAs } from "@sequoia-leaf/factory";
import { BARK, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { ell, R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { bricks } from "./assembler.ts";
import { TILE } from "./belts.ts";
import { arch, fitted } from "./machines.ts";
import { CLAY, DARK, IRON } from "./pal.ts";

const FURNACE = kind("furnace");
/** How far the picture reaches past its box on each side, for its ways out, and above it, for its stack. */
export const PAD = 6;
export const TALL = 30;
const BOX = TILE * 3;
/** The stack: its middle across the box, its foot and its throat down the box (the throat above it), and its half-width at each. */
const STACK = { cx: 24, foot: 26, throat: -24, footHalf: 9, throatHalf: 6 } as const;
/** Dark firebrick, darkest first: the stack is darker than the hearth's brick, for the heat it holds. */
const FIREBRICK = ["#3d1d1a", "#5c2a24", "#7a3a2e"] as const;

/** Where the top of its throat is in its box, for the puff of smoke it lets go. */
export const throatTop: readonly [number, number] = [STACK.cx, STACK.throat - 3];

/** The stack's half-width at a row of the box, narrowing from its foot to its throat. */
const halfAt = (row: number): number =>
  Math.round(
    STACK.throatHalf +
      ((STACK.footHalf - STACK.throatHalf) * (row - STACK.throat)) / Math.max(1, STACK.foot - STACK.throat),
  );

/**
 * The hearth: a floor of brick, a brick face in front with the fire's mouth in it, and the fire: out
 * (0), dimmed (1), or lit in one of two flickers (2, 3).
 */
function hearth(g: Ctx, x: number, y: number, fire: number): void {
  R(g, x + 1, y + 3, BOX - 2, 34, BARK[0]);
  bricks(g, x + 2, y + 4, BOX - 4, 32, 61);
  R(g, x + 2, y + 4, BOX - 4, 1, CLAY[1]);
  bricks(g, x + 2, y + 36, BOX - 4, 10, 62);
  R(g, x + 2, y + 36, BOX - 4, 1, CLAY[1]);
  R(g, x + 2, y + 46, BOX - 4, 1, BARK[0]);
  arch(g, x + 17, y + 37, 14, 9, INK);
  if (fire <= 1) {
    arch(g, x + 18, y + 38, 12, 8, DARK);
    if (fire === 1) R(g, x + 19, y + 44, 10, 2, CLAY[0]);
    return;
  }
  arch(g, x + 18, y + 38, 12, 8, CLAY[0]);
  R(g, x + 19, y + 41, 10, 5, GOLD[0]);
  for (const fx of fire === 2 ? [20, 25] : [22, 27]) R(g, x + fx, y + 39, 2, 3, GOLD[1]);
}

/** The stack: dark firebrick, lit on its left, its shadow on the hearth, an iron band every few rows, and its throat. */
function stack(g: Ctx, x: number, y: number, grade: number, fire: number): void {
  const { cx, foot, throat } = STACK;
  ell(g, x + cx + 3, y + foot + 1, STACK.footHalf + 3, 4, IRON[0]);
  for (let row = throat; row <= foot; row++) {
    const half = halfAt(row);
    R(g, x + cx - half, y + row, half * 2, 1, FIREBRICK[1]);
    R(g, x + cx - half, y + row, 2, 1, FIREBRICK[2]);
    R(g, x + cx + half - 3, y + row, 3, 1, FIREBRICK[0]);
  }
  for (let row = throat + 5; row < foot - 2; row += 9) {
    const half = halfAt(row) + 1;
    R(g, x + cx - half, y + row, half * 2, 2, IRON[2]);
    R(g, x + cx - half, y + row, half * 2, 1, IRON[4]);
  }
  // The throat: an iron rim, and inside it dark, or lit while it works.
  const half = STACK.throatHalf;
  ell(g, x + cx, y + throat, half + 0.5, 2.6, IRON[3]);
  ell(g, x + cx, y + throat, half - 1.5, 1.4, fire >= 2 ? GOLD[0] : fire === 1 ? CLAY[0] : INK);
  if (fire >= 2) R(g, x + cx - 1 + (fire === 2 ? 0 : 1), y + throat - 1, 2, 1, GOLD[1]);
  if (grade >= 3) {
    R(g, x + cx - half - 1, y + throat + 2, half * 2 + 2, 2, CLAY[0]);
    R(g, x + cx - half - 1, y + throat + 2, half * 2 + 2, 1, CLAY[1]);
  }
}

/** The pipe: from the throat's right, out and down the stack's right side to the hearth's floor. */
function pipe(g: Ctx, x: number, y: number): void {
  const { cx, foot, throat } = STACK;
  const px = x + cx + STACK.footHalf + 3;
  R(g, x + cx + STACK.throatHalf, y + throat + 3, px - (x + cx + STACK.throatHalf) + 3, 3, IRON[2]);
  R(g, x + cx + STACK.throatHalf, y + throat + 3, px - (x + cx + STACK.throatHalf) + 3, 1, IRON[4]);
  R(g, px, y + throat + 3, 3, foot - throat - 4, IRON[2]);
  R(g, px, y + throat + 3, 1, foot - throat - 4, IRON[4]);
  R(g, px - 1, y + foot - 2, 5, 2, IRON[3]);
}

/** A box from a tile's corner: across, down, wide, high. */
type Box = readonly [number, number, number, number];
/**
 * A way out by the way it leaves, from the corner of the tile it leaves from: its runner or notch, the
 * channel down it, its lip where what it sends leaves, and the plug's collar over that lip.
 */
const WAYS: readonly { run: Box; channel: Box; lip: Box; collar: Box }[] = [
  { run: [8, 5, 7, 5], channel: [9, 7, 5, 1], lip: [13, 7, 1, 1], collar: [13, 6, 2, 3] },
  { run: [5, 8, 5, 7], channel: [7, 9, 1, 5], lip: [7, 13, 1, 1], collar: [6, 13, 3, 2] },
  { run: [1, 5, 7, 5], channel: [2, 7, 5, 1], lip: [1, 7, 1, 1], collar: [1, 6, 2, 3] },
  { run: [5, 1, 5, 7], channel: [7, 2, 1, 5], lip: [7, 1, 1, 1], collar: [6, 1, 3, 2] },
];
/** A way out's colours: its body and lit edge, and its channel and lip at rest and while it works (the metal's glowing). */
const LOOKS = {
  metal: { body: CLAY[0], edge: CLAY[1], channel: [IRON[1], GOLD[0]], lip: [CLAY[1], GOLD[1]] },
  slag: { body: IRON[2], edge: IRON[4], channel: [IRON[1], IRON[1]], lip: [IRON[4], IRON[4]] },
} as const;

/**
 * A way out on the edge of the box's tile (`tx`, `ty`) toward `way`: for the metal a clay runner,
 * glowing while it works (`look` 1); for the slag an iron notch, a grey bead at its lip. Stopped (`look`
 * 2), its lip wears a dark plug in an iron collar.
 */
function way(g: Ctx, x: number, y: number, at: readonly [number, number, number], slag: boolean, look: number): void {
  const [tx, ty, w] = at;
  const p = WAYS[w & 3] ?? WAYS[0];
  if (!p) return;
  const c = slag ? LOOKS.slag : LOOKS.metal;
  const [ox, oy] = [x + tx * TILE, y + ty * TILE];
  const put = (b: Box, col: string, grow = 0): void =>
    R(g, ox + b[0] - grow, oy + b[1] - grow, b[2] + grow * 2, b[3] + grow * 2, col);
  put(p.run, INK, 1);
  put(p.run, c.body);
  put([p.run[0], p.run[1], p.run[2], 1], c.edge);
  if (look === 2) {
    put(p.collar, IRON[3]);
    put(p.lip, INK);
    return;
  }
  put(p.channel, c.channel[look] ?? c.channel[0]);
  put(p.lip, c.lip[look] ?? c.lip[0]);
}

/** Its ways out facing `d`: each one's tile in its box, the way it leaves, and whether it sends the slag. */
function waysOf(d: number): readonly (readonly [readonly [number, number, number], boolean])[] {
  return outsAs(FURNACE, d).map((o) => [[o.dx + 1, o.dy + 1, o.way] as const, o.also] as const);
}

/**
 * The blast furnace facing `d` at a grade, its box at (PAD, PAD + TALL): its fire as `fire` says
 * (`hearth`), and its way out that sends the metal (0) or the slag (1) stopped as `plug` says (-1 none).
 */
function picture(grade: number, d: number, plug: number, fire: number): HTMLCanvasElement {
  const { c, g } = makeCanvas(BOX + PAD * 2, BOX + PAD * 2 + TALL);
  const x = PAD;
  const y = PAD + TALL;
  hearth(g, x, y, fire);
  fitted(g, grade, x + 3, y + 36, BOX - 6, x + 7, y + 40);
  for (const [at, slag] of waysOf(d)) way(g, x, y, at, slag, plug === (slag ? 1 : 0) ? 2 : fire >= 2 ? 1 : 0);
  pipe(g, x, y);
  stack(g, x, y, grade, fire);
  return c;
}

/** The blast furnace for a button or a card, small: its banded stack on the hearth, its throat and mouth lit. */
export function furnaceIcon(grade: number): HTMLCanvasElement {
  const { c, g } = makeCanvas(22, 22);
  bricks(g, 0, 15, 22, 7, 63);
  R(g, 0, 15, 22, 1, CLAY[1]);
  arch(g, 8, 17, 6, 5, INK);
  R(g, 9, 19, 4, 3, GOLD[0]);
  for (let row = 1; row < 16; row++) {
    const half = 3 + Math.round((row * 2) / 15);
    R(g, 11 - half, row, half * 2, 1, FIREBRICK[1]);
    R(g, 11 - half, row, 1, 1, FIREBRICK[2]);
    R(g, 11 + half - 2, row, 2, 1, FIREBRICK[0]);
  }
  for (const row of [5, 10])
    R(g, 11 - (4 + Math.round((row * 2) / 15)), row, (4 + Math.round((row * 2) / 15)) * 2, 1, IRON[3]);
  R(g, 8, 0, 6, 2, IRON[3]);
  R(g, 9, 0, 4, 1, GOLD[0]);
  if (grade >= 2) R(g, 1, 15, 20, 1, GOLD[0]);
  return c;
}

/** Each picture, made once: by grade, way, way stopped and fire. */
const pictures = new Map<string, HTMLCanvasElement>();
export function furnaceOf(grade: number, d: number, plug: number, fire: number): HTMLCanvasElement {
  const key = `${grade}:${d & 3}:${plug}:${fire}`;
  const had = pictures.get(key);
  if (had) return had;
  const made = picture(grade, d & 3, plug, fire);
  pictures.set(key, made);
  return made;
}

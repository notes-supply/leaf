/**
 * The unpacker's picture: a floor of planks two tiles by two, a big open crate on it with its lid
 * propped against its back and a rope cut loose across its top, and a short wooden chute out of its
 * way out, the left tile of its front. Plain, for now: dark until seams are laid.
 */
import { kind, outsAs } from "@sequoia-leaf/factory";
import { BARK, PAPER } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "./belts.ts";
import { DARK } from "./pal.ts";

const UNPACKER = kind("unpacker");
/** How far the picture reaches past its box on each side, for its chute, and above it, for its lid. */
export const PAD = 6;
export const TALL = 8;
const BOX = TILE * 2;

/** Its way out facing `d`: the tile of its box it leaves from, and the way. */
function outOf(d: number): readonly [number, number, number] {
  const o = outsAs(UNPACKER, d)[0];
  return o ? [o.dx, o.dy, o.way] : [1, 0, d];
}

/** A floor of planks over the whole box, their joins dark. */
function floor(g: Ctx, x: number, y: number): void {
  R(g, x, y, BOX, BOX, BARK[3]);
  for (let py = y + 4; py < y + BOX; py += 5) R(g, x, py, BOX, 1, BARK[1]);
  R(g, x, y, BOX, 1, BARK[4]);
}

/** The crate: open, its lid leaning at its back, its boards pale with dark ends, a loose rope across. */
function crate(g: Ctx, x: number, y: number): void {
  R(g, x + 5, y - TALL + 2, BOX - 10, TALL, PAPER[0]);
  R(g, x + 5, y - TALL + 2, BOX - 10, 1, PAPER[1]);
  R(g, x + 4, y + 4, BOX - 8, BOX - 10, PAPER[0]);
  R(g, x + 4, y + 4, BOX - 8, 2, PAPER[2]);
  R(g, x + 7, y + 7, BOX - 14, BOX - 16, DARK);
  for (const ex of [x + 4, x + BOX - 6]) R(g, ex, y + 4, 2, BOX - 10, BARK[2]);
  R(g, x + 6, y + BOX / 2 - 1, BOX - 12, 1, BARK[0]);
}

/** A short wooden chute on the box's tile (`tx`, `ty`) toward `way`, out past its edge. */
function chute(g: Ctx, x: number, y: number, tx: number, ty: number, way: number): void {
  const ox = x + tx * TILE;
  const oy = y + ty * TILE;
  const [cx, cy, w, h] =
    way === 0
      ? [ox + 12, oy + 5, 10, 6]
      : way === 1
        ? [ox + 5, oy + 12, 6, 10]
        : way === 2
          ? [ox - 6, oy + 5, 10, 6]
          : [ox + 5, oy - 6, 6, 10];
  R(g, cx, cy, w, h, BARK[2]);
  R(g, cx + 1, cy + 1, w - 2, h - 2, BARK[4]);
}

/** The unpacker facing `d`, its box at (PAD, PAD + TALL). */
function picture(d: number): HTMLCanvasElement {
  const { c, g } = makeCanvas(BOX + PAD * 2, BOX + PAD * 2 + TALL);
  const x = PAD;
  const y = PAD + TALL;
  const [tx, ty, way] = outOf(d);
  floor(g, x, y);
  crate(g, x, y);
  chute(g, x, y, tx, ty, way);
  return c;
}

/** The unpacker for a button or a card, small: the open crate, its lid behind, the rope across. */
export function unpackerIcon(): HTMLCanvasElement {
  const { c, g } = makeCanvas(22, 22);
  R(g, 3, 1, 16, 6, PAPER[0]);
  R(g, 3, 1, 16, 1, PAPER[1]);
  R(g, 1, 7, 20, 14, PAPER[0]);
  R(g, 1, 7, 20, 2, PAPER[2]);
  R(g, 4, 10, 14, 8, DARK);
  R(g, 1, 7, 2, 14, BARK[2]);
  R(g, 19, 7, 2, 14, BARK[2]);
  R(g, 3, 13, 16, 1, BARK[0]);
  return c;
}

/** Each picture, made once: by way. */
const pictures = new Map<number, HTMLCanvasElement>();
export function unpackerOf(d: number): HTMLCanvasElement {
  const had = pictures.get(d & 3);
  if (had) return had;
  const made = picture(d & 3);
  pictures.set(d & 3, made);
  return made;
}

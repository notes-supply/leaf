/**
 * The map's names on plates, in the game's manner (`figure/plate.ts`) and at the page's own scale for
 * words (`wordPixels`: as the yard's signs are written), thinned out by how much each matters when
 * they crowd: a town's first, then the sites somebody holds and the one pressed, then free sites. A
 * plate is put up only where its place is on the canvas, and never over another.
 */
import { unit } from "@sequoia-leaf/kit/dom.ts";
import { widthOf } from "@sequoia-leaf/kit/text.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

import { writePlate } from "../figure/plate.ts";
import type { Plate } from "./draw.ts";

/** Pixels of the game's letters a site is across before its name's plate is put on it. */
export const LABEL_ROOM = 64;

/** Screen pixels to a pixel of the game's letters, as the page writes its signs: a whole number, the interface's unit at the screen's pixel ratio (three quarters of it on a sharp screen). */
export const wordPixels = (dpr: number): number => Math.max(1, Math.round(unit() * dpr * (dpr >= 2 ? 0.75 : 1)));

/** A plate that fits: where its foot is on the picture, what it says, gold or cream. */
export interface Placed {
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly gold: boolean;
}

/** The plates that fit on a picture `w` by `h`, the ones that matter most first, none over another; `px` screen pixels to a pixel of the letters. */
export function placePlates(g: Ctx, plates: readonly Plate[], px: number, w: number, h: number): Placed[] {
  const taken: { x0: number; y0: number; x1: number; y1: number }[] = [];
  const out: Placed[] = [];
  for (const p of plates.toSorted((a, b) => a.rank - b.rank)) {
    if (p.x < 0 || p.y < 0 || p.x >= w || p.y >= h) continue;
    const pw = widthOf(g, p.text, px) + 6 * px;
    const box = { x0: p.x - pw / 2 - px, y0: p.y - 12 * px - px, x1: p.x + pw / 2 + px, y1: p.y + px };
    if (taken.some((t) => !(t.x1 < box.x0 || t.x0 > box.x1 || t.y1 < box.y0 || t.y0 > box.y1))) continue;
    taken.push(box);
    out.push({ x: p.x, y: p.y, text: p.text, gold: p.gold });
  }
  return out;
}

/** Writes placed plates on a strip of the picture whose top is `top` (each plate across it written on it, in part). */
export function writePlaced(g: Ctx, placed: readonly Placed[], px: number, top: number): void {
  const h = g.canvas.height;
  for (const p of placed)
    if (p.y + px >= top && p.y - 13 * px < top + h) writePlate(g, p.text, p.x, p.y - top, 1, px, p.gold, false);
}

/** Writes the plates that fit on a canvas, the ones that matter most first; `px` screen pixels to a pixel of the letters. */
export function writePlates(g: Ctx, plates: readonly Plate[], px: number): void {
  for (const p of placePlates(g, plates, px, g.canvas.width, g.canvas.height))
    writePlate(g, p.text, p.x, p.y, 1, px, p.gold);
}

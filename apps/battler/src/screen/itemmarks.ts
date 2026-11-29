/**
 * The marks drawn on the table for an item in the hand or pointed at: brackets at the feet of
 * figures that would take it, and a small heart beside the stars of each fielded figure that wants
 * it.
 */
import { framesOf } from "@sequoia-leaf/figures/sprites.ts";
import { CREAM, GOLD, INK, SKY } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

import type { Marks } from "./gesture.ts";
import { pawns } from "./pawns.ts";
import { V } from "./stage.ts";

const HEART = [
  [-1, 0, INK],
  [1, 0, INK],
  [0, -1, INK],
  [0, 1, INK],
  [0, 0, SKY[5]],
] as const;

function drawHeart(g: Ctx, x: number, y: number): void {
  for (const [dx, dy, c] of HEART) {
    R(g, x + dx + 1, y + dy, 1, 1, c);
    R(g, x + dx + 3, y + dy, 1, 1, c);
    R(g, x + dx, y + dy + 1, 5, 1, c);
    R(g, x + dx + 1, y + dy + 2, 3, 1, c);
    R(g, x + dx + 2, y + dy + 3, 1, 1, c);
  }
}

/** Brackets and hearts showing which figures can take or want the item in hand. */
export function drawItemMarks(g: Ctx, marks: Marks): void {
  for (const id of marks.takers) {
    const p = pawns.get(id);
    if (!p) continue;
    const on = id === marks.taker || marks.wanters.includes(id);
    g.globalAlpha = on ? 1 : 0.5 + 0.3 * Math.sin(V.t * 6);
    const x = Math.round(V.bx + p.x);
    const y = Math.round(V.by + p.y);
    const c = id === marks.taker ? CREAM : GOLD[2];
    R(g, x - 8, y + 2, 4, 1, c);
    R(g, x + 5, y + 2, 4, 1, c);
    R(g, x - 9, y, 1, 2, c);
    R(g, x + 9, y, 1, 2, c);
  }
  g.globalAlpha = 1;
  for (const id of marks.wanters) {
    const p = pawns.get(id);
    if (!p || p.id === marks.held) continue;
    drawHeart(g, Math.round(V.bx + p.x + 11), Math.round(V.by + p.y - framesOf(p.kind).tall - 7));
  }
}

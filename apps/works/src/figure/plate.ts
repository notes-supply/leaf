/**
 * A name plate: somebody's name on a dark plate over their head, on the page's words (a canvas at the
 * screen's own pixels, over the picture), kept inside the screen's edge. Every room's people wear
 * one: a yard's visitors (`others.ts`), the owner's in gold, and the country's (`crowd.ts`).
 */
import { CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { widthOf, write } from "@sequoia-leaf/kit/text.ts";
import { clamp, type Ctx } from "@sequoia-leaf/kit/util.ts";

/** Writes `name` on a plate whose foot is at `hx`, `hy` (the canvas's pixels), `px` canvas pixels to a pixel of the letters. */
export function writePlate(
  ctx: Ctx,
  name: string,
  hx: number,
  hy: number,
  alpha: number,
  px: number,
  gold = false,
  kept = true,
): void {
  const pad = 2 * px;
  const [wide, high] = [ctx.canvas.width, ctx.canvas.height];
  const w = widthOf(ctx, name, px) + 6 * px;
  const h = 12 * px;
  // Kept on the canvas, unless the canvas is a strip of a larger picture (`map/plates.ts`).
  const x = kept ? clamp(hx - Math.round(w / 2), pad, Math.max(pad, wide - w - pad)) : hx - Math.round(w / 2);
  const y = kept ? clamp(hy - h, pad, Math.max(pad, high - h - pad)) : hy - h;
  ctx.globalAlpha = alpha * 0.72;
  ctx.fillStyle = INK;
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = alpha;
  write(ctx, name, x + 3 * px, y + 2 * px, { px, colour: gold ? GOLD[2] : CREAM, shadow: false });
  ctx.globalAlpha = 1;
}

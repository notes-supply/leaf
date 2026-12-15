/** A blueprint's layout as the line over the dock shows it (`dock.ts`): a small picture, a dot to a tile. */
import { boxOf, DX, DY, type Land, LEAPFROG, type Piece, SPANS } from "@sequoia-leaf/factory";
import { shown } from "@sequoia-leaf/kit/dom.ts";
import { GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { armMark } from "../art/arm.ts";
import { pageOf } from "../kinds/index.ts";

/** Largest drawn blueprint area in canvas pixels, leaving 1 pixel of ink on each side inside the fixed well. */
export const THUMB_MAX_W = 34;
export const THUMB_MAX_H = 24;

interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/**
 * The tile box a blueprint's picture covers: for an area blueprint its pieces' box; for a plan of
 * the whole yard, its pieces together with the 3×3 depot and a small margin, clamped to the land,
 * so the built layout fills the thumbnail instead of shrinking into unowned plots.
 */
function areaOf(pieces: readonly Piece[], land: Land | null): Box {
  const b = boxOf(pieces);
  if (!land) return { x: b.x, y: b.y, w: Math.max(1, b.w), h: Math.max(1, b.h) };
  const [dx, dy] = land.depot;
  const has = b.w > 0 && b.h > 0;
  const x0 = Math.max(0, Math.min(dx - 1, has ? b.x : dx - 1) - 2);
  const y0 = Math.max(0, Math.min(dy - 1, has ? b.y : dy - 1) - 2);
  const x1 = Math.min(land.w - 1, Math.max(dx + 1, has ? b.x + b.w - 1 : dx + 1) + 2);
  const y1 = Math.min(land.h - 1, Math.max(dy + 1, has ? b.y + b.h - 1 : dy + 1) + 2);
  return { x: x0, y: y0, w: Math.max(1, x1 - x0 + 1), h: Math.max(1, y1 - y0 + 1) };
}

/**
 * A blueprint's layout as a small picture on dark, bounded to fit inside the fixed thumbnail well:
 * belts pale, gatherers green, machines gold, power blue. A plan of the whole yard (`land`) shows
 * its built layout around the gold depot, scaled cleanly so no tile vanishes and every card stays
 * one uniform size.
 */
export function thumb(pieces: readonly Piece[], land: Land | null = null): HTMLCanvasElement {
  const box = areaOf(pieces, land);
  const dot = Math.max(1, Math.min(4, Math.floor(Math.min(THUMB_MAX_W / box.w, THUMB_MAX_H / box.h))));
  const fit = dot > 1 ? dot : Math.min(THUMB_MAX_W / box.w, THUMB_MAX_H / box.h, 1);
  const tw = Math.max(1, Math.round(box.w * fit));
  const th = Math.max(1, Math.round(box.h * fit));
  const { c, g } = makeCanvas(tw + 2, th + 2);
  g.fillStyle = INK;
  g.fillRect(0, 0, c.width, c.height);
  const px = (tx: number): number => 1 + Math.min(tw - dot, Math.max(0, Math.floor(((tx - box.x) * tw) / box.w)));
  const py = (ty: number): number => 1 + Math.min(th - dot, Math.max(0, Math.floor(((ty - box.y) * th) / box.h)));
  if (land) {
    const [dx, dy] = land.depot;
    const x0 = px(dx - 1);
    const y0 = py(dy - 1);
    const dw = Math.max(2, px(dx + 1) + dot - x0);
    const dh = Math.max(2, py(dy + 1) + dot - y0);
    g.fillStyle = GOLD[2];
    g.fillRect(x0, y0, Math.min(dw, c.width - 1 - x0), Math.min(dh, c.height - 1 - y0));
  }
  for (const p of pieces) {
    if (p.kind === LEAPFROG && dot > 1) {
      armMark(g, px(p.x), py(p.y), dot, p.dir);
      continue;
    }
    g.fillStyle = pageOf(p.kind)?.dot ?? "#cbb894";
    g.fillRect(px(p.x), py(p.y), dot, dot);
    if (SPANS[p.kind] === 1) {
      g.fillRect(px(p.x + DX[p.dir] * (p.span + 1)), py(p.y + DY[p.dir] * (p.span + 1)), dot, dot);
    }
  }
  return shown(c, 0.5);
}

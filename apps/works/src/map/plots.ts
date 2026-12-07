/**
 * A yard's plots far out (`docs/COUNTRY.md` 11): which tiles of its owned plots have something built on
 * them (`plotMask`), the box round its owned plots (`ownedBox`), and its plan's picture cut to them
 * under the yard's dusk (`cutPlan`), for your own yard (`map/country.ts`) and the neighbours'
 * (`map/yards.ts`) alike.
 */
import { type Land, NONE } from "@sequoia-leaf/factory";
import { type Ctx, makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { DUSK } from "../lamplight.ts";

/** A box of a land's tiles: its corner and its size. */
export interface Window {
  readonly x0: number;
  readonly y0: number;
  readonly w: number;
  readonly h: number;
}

/** The yard's dusk (`lamplight.ts`, `DUSK`) as a canvas fills with it. */
const DUSK_CSS = `rgba(${Math.round(((DUSK[0] ?? 0) * 255) / (DUSK[3] ?? 1))}, ${Math.round(((DUSK[1] ?? 0) * 255) / (DUSK[3] ?? 1))}, ${Math.round(((DUSK[2] ?? 0) * 255) / (DUSK[3] ?? 1))}, ${DUSK[3] ?? 0})`;

/**
 * A tile a pixel over a window of a yard's land, opaque where something of the yard stands (a piece, a
 * line, the depot) on a plot it owns. The rest, its bare ground and the plots it does not own, is drawn
 * from its site's land as every site's is (`sites.ts`): far out a yard is what it has built over its
 * clearing, never a box of the plan's ground round whoever stands in it.
 */
export function plotMask(
  y: { readonly land: Land; readonly kind: ArrayLike<number> },
  owned: readonly boolean[],
  win?: Window,
): HTMLCanvasElement {
  const { land } = y;
  const w = win ?? { x0: 0, y0: 0, w: land.w, h: land.h };
  const { c, g } = makeCanvas(w.w, w.h);
  const img = g.createImageData(w.w, w.h);
  for (let j = 0; j < w.h; j++)
    for (let i = 0; i < w.w; i++) {
      const at = (w.y0 + j) * land.w + w.x0 + i;
      if (owned[land.plot[at] ?? NONE] === true && (y.kind[at] ?? NONE) !== NONE) img.data[(j * w.w + i) * 4 + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  return c;
}

/** A plan's picture cut to a mask (a tile a pixel) under the yard's dusk, into `into` where it is the same size, else a new canvas. */
export function cutPlan(
  plan: HTMLCanvasElement,
  mask: HTMLCanvasElement,
  into: { c: HTMLCanvasElement; g: Ctx } | null,
): { c: HTMLCanvasElement; g: Ctx } {
  const same = into?.c.width === plan.width && into.c.height === plan.height;
  const out = same ? into : makeCanvas(plan.width, plan.height);
  const { g } = out;
  g.globalCompositeOperation = "copy";
  g.drawImage(plan, 0, 0);
  g.globalCompositeOperation = "destination-in";
  g.imageSmoothingEnabled = false;
  g.drawImage(mask, 0, 0, plan.width, plan.height);
  // Under the yard's own dusk, as the land round it is (`looks.ts`): on the plan's own pixels only.
  g.globalCompositeOperation = "source-atop";
  g.fillStyle = DUSK_CSS;
  g.fillRect(0, 0, plan.width, plan.height);
  g.globalCompositeOperation = "source-over";
  return out;
}

/** The box of the plots a yard owns on its land; none where it owns none. */
export function ownedBox(land: Land, owned: readonly boolean[]): Window | null {
  const mine = land.plots.filter((_p, n) => owned[n] === true);
  if (mine.length === 0) return null;
  const x0 = Math.min(...mine.map((p) => p.x));
  const y0 = Math.min(...mine.map((p) => p.y));
  return { x0, y0, w: Math.max(...mine.map((p) => p.x + p.w)) - x0, h: Math.max(...mine.map((p) => p.y + p.h)) - y0 };
}

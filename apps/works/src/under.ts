/**
 * Under the page's picture while the view moves between the yard's near steps and the country's
 * driving rung (`camera.ts`, `glide.ts`): the rung, drawn as it is and live, on a canvas the screen's
 * size at its own pixels, the point the move goes about (where you are drawn) on the same place of the
 * country as in the near view over it. The near view shrinks to it or grows from it, never larger than
 * its own pixels, and the rung shows round it; once the move ends, it goes.
 */
import type { Pt } from "@sequoia-leaf/kit/util.ts";

import { planAt } from "./far.ts";
import { layout } from "./layout.ts";
import { countryFar } from "./map/country.ts";
import { toCountry } from "./origin.ts";
import { picture } from "./picture.ts";
import { S, toYard } from "./state.ts";

const under: { canvas: HTMLCanvasElement | null } = { canvas: null };

/** The canvas under the picture: the screen's size, taking no press. */
function underCanvas(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.id = "under";
  Object.assign(c.style, {
    position: "fixed",
    left: "0",
    top: "0",
    pointerEvents: "none",
    imageRendering: "pixelated",
  });
  return c;
}

/** Draws the rung of `px` screen pixels a tile under the picture, the point `about` (CSS pixels) where the near view has it. */
export function drawUnder(px: number, about: Pt): void {
  const far = countryFar.now;
  if (far === null) return;
  const c = (under.canvas ??= underCanvas());
  if (c.nextElementSibling !== picture.canvas) picture.canvas.before(c);
  const dpr = window.devicePixelRatio || 1;
  const [w, h] = [Math.round(window.innerWidth * dpr), Math.round(window.innerHeight * dpr)];
  if (c.width !== w || c.height !== h) [c.width, c.height] = [w, h];
  Object.assign(c.style, { width: `${window.innerWidth}px`, height: `${window.innerHeight}px` });
  const g = c.getContext("2d");
  if (g === null) return;
  // The country's tile under the point the move goes about, at the rung's scale on the same pixel of the screen.
  const yard = toYard(about.x, about.y);
  const at = toCountry(yard.x, yard.y);
  const corner = { x: Math.round((at.x / 16) * px - about.x * dpr), y: Math.round((at.y / 16) * px - about.y * dpr) };
  far.ownLand(S.world.land, layout(S.world).owned);
  far.under(g, { s: px, c: corner, w, h });
  // The yard's plan over it as the rung lays it, from 2 pixels a tile: so nothing changes as the rung is taken.
  if (px >= 2) {
    // The yard's corner, in the country's pixels.
    const at0 = toCountry(0, 0);
    const [x, y] = [Math.round((at0.x / 16) * px) - corner.x, Math.round((at0.y / 16) * px) - corner.y];
    g.drawImage(planAt(S.world, layout(S.world), px), x, y);
  }
  c.hidden = false;
}

/** The move has ended: nothing is under the picture. */
export function hideUnder(): void {
  if (under.canvas !== null) under.canvas.hidden = true;
}

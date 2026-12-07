/**
 * Under the page's picture while the view moves between the yard's near steps and the country's
 * driving rung (`camera.ts`, `glide.ts`): the rung, drawn as it is and live, at the screen's own
 * pixels, the point the move goes about (where you are drawn) on the same place of the country as in
 * the near view over it. The near view shrinks to it or grows from it, never larger than its own
 * pixels, and the rung shows round it; once the move ends, it goes.
 *
 * The rung is laid from the far map's tiles (`map/ahead.ts`, made ahead while you get up) on a canvas a
 * little larger than the screen, moved under it as the point does, so a move's frames draw no land;
 * the yard's plan as the rung lays it on a canvas of its own over that.
 */
import { makeCanvas, type Pt } from "@sequoia-leaf/kit/util.ts";

import { planAt } from "./far.ts";
import { layout } from "./layout.ts";
import { countryFar } from "./map/country.ts";
import { toCountry } from "./origin.ts";
import { picture, stage } from "./picture.ts";
import { S, toYard } from "./state.ts";

type Canvas = ReturnType<typeof makeCanvas>;
const under: { land: Canvas | null; plan: Canvas | null } = { land: null, plan: null };

/** A canvas under the picture, the screen's pixels to its own, taking no press. */
function underCanvas(id: string): Canvas {
  const made = makeCanvas(1, 1, true);
  made.c.id = id;
  Object.assign(made.c.style, {
    position: "fixed",
    left: "0",
    top: "0",
    pointerEvents: "none",
    imageRendering: "pixelated",
    transformOrigin: "0 0",
  });
  return made;
}

/** A canvas laid with its corner `x`, `y` screen pixels from the screen's, each of its pixels one of the screen's. */
function lay(c: HTMLCanvasElement, x: number, y: number, dpr: number): void {
  Object.assign(c.style, {
    width: `${c.width / dpr}px`,
    height: `${c.height / dpr}px`,
    transform: `translate(${x / dpr}px, ${y / dpr}px)`,
  });
  c.hidden = false;
}

/** Draws the rung of `px` screen pixels a tile under the picture, the point `about` (CSS pixels) where the near view has it. */
export function drawUnder(px: number, about: Pt): void {
  const far = countryFar.now;
  const g = stage.on?.p;
  if (far === null || g === undefined) return;
  const land = (under.land ??= underCanvas("under"));
  const plan = (under.plan ??= underCanvas("under-plan"));
  if (plan.c.nextElementSibling !== picture.canvas || land.c.nextElementSibling !== plan.c)
    picture.canvas.before(land.c, plan.c);
  const dpr = window.devicePixelRatio || 1;
  const [w, h] = [Math.round(window.innerWidth * dpr), Math.round(window.innerHeight * dpr)];
  // The country's tile under the point the move goes about, at the rung's scale on the same pixel of the screen.
  const yard = toYard(about.x, about.y);
  const at = toCountry(yard.x, yard.y);
  const corner = { x: Math.round((at.x / 16) * px - about.x * dpr), y: Math.round((at.y / 16) * px - about.y * dpr) };
  far.ownLand(S.world.land, layout(S.world).owned);
  const laid = far.under(g, land, { s: px, c: corner, w, h }, performance.now());
  lay(land.c, laid.x - corner.x, laid.y - corner.y, dpr);
  // The yard's plan over it as the rung lays it, from 2 pixels a tile: so nothing changes as the rung is taken.
  if (px < 2) {
    plan.c.hidden = true;
    return;
  }
  const pic = planAt(S.world, layout(S.world), px);
  if (plan.c.width !== pic.width || plan.c.height !== pic.height)
    [plan.c.width, plan.c.height] = [pic.width, pic.height];
  plan.g.clearRect(0, 0, pic.width, pic.height);
  plan.g.drawImage(pic, 0, 0);
  // The yard's corner, in the country's pixels.
  const at0 = toCountry(0, 0);
  lay(plan.c, Math.round((at0.x / 16) * px) - corner.x, Math.round((at0.y / 16) * px) - corner.y, dpr);
}

/** The move has ended: nothing is under the picture. */
export function hideUnder(): void {
  for (const c of [under.land, under.plan]) if (c !== null) c.c.hidden = true;
}

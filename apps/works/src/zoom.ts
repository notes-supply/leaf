/**
 * How big the yard is drawn. The picture is a whole number of screen pixels to each of the yard's:
 * the size that suits the screen, and the steps over or under it the member has asked for. Past one
 * screen pixel for each of the yard's there are two steps more, where the yard is drawn as a plan
 * (`plan.ts`) at a whole number of screen pixels to a tile. The camera zooms within these steps,
 * and the screen's record keeps them, so neither asks for a step the other would not take.
 */

import { clamp } from "@sequoia-leaf/kit/util.ts";

import { DRIVE } from "./figure/feel.ts";

/** The most steps the view may be zoomed in, and out, from the size that suits the screen. */
export const ZOOM = { in: 3, out: 32 } as const;

/** The size that suits the screen: the town's own scale, so a tile here is as big as a tile there. */
export const natural = (cw: number, ch: number): number => Math.max(1, Math.floor(Math.min(cw / 160, ch / 176)));

/**
 * The steps of the plan, further out than one screen pixel for each of the yard's: how many screen
 * pixels a tile is at each. A tile of the picture is sixteen of the yard's pixels.
 */
export const FAR = [8, 4] as const;

/**
 * The step drawn for so many steps from `base`: a whole number of screen pixels to each of the
 * yard's, out as far as one; then as many steps of the plan as `far` allows (0, then -1); and no
 * further in or out than `ZOOM` allows.
 */
export const zoomFor = (base: number, steps: number, far = 0): number =>
  clamp(base + steps, Math.max(1 - Math.min(far, FAR.length), base - ZOOM.out), base + ZOOM.in);

/** How many screen pixels to a tile a step is drawn at. */
export const tilePx = (step: number): number => (step >= 1 ? step * 16 : (FAR[-step] ?? 4));

/**
 * How many steps of the plan a window lets the view go out to, for a yard whose plots reach so many
 * tiles across and down: one more for as long as the yard is not whole in view at the step before,
 * in the part of the window the interface leaves clear (in screen pixels). So a window that shows
 * the whole yard at a step goes no further out than that, and a yard of one plot has none.
 */
export function farSteps(tilesAcross: number, tilesDown: number, clearW: number, clearH: number): number {
  let steps = 0;
  for (let px = 16; steps < FAR.length && (tilesAcross * px > clearW || tilesDown * px > clearH); steps++)
    px = FAR[steps] ?? px;
  return steps;
}

/**
 * The furthest-out near step (screen pixels to each of the yard's) for a canvas `cw` by `ch` whose
 * view fits half the floor's window each way (`win`, in art pixels, `floor.ts`'s `windowSize`): so
 * no near view needs more ground than the window holds with room to paint ahead. For the country; a
 * yard alone keeps every step it has.
 */
export const furthestNear = (cw: number, ch: number, win: { readonly w: number; readonly h: number }): number =>
  Math.max(1, Math.ceil(cw / Math.floor(win.w / 2)), Math.ceil(ch / Math.floor(win.h / 2)));

/** What the view driven at asks of a step: the trap no smaller than so many CSS pixels across (its side is so many art pixels), and so many seconds of its pace across the screen. */
export const DRIVEN = { trapCss: 24, trapArt: 38, seconds: 3 } as const;

/**
 * The far step a road between towns is driven at, once the zoom ladder has one that draws the land
 * live (a tile 4 to 6 screen pixels, you and other people as markers); until then none, and a road is
 * driven at the furthest near step.
 */
export const ROAD_STEP: number | null = null;

/**
 * The step the trap is driven at on its ground (`DRIVE`'s paces), for a screen `w` by `h` of its own
 * pixels, `dpr` of them to a CSS pixel, the floor's window `win`: on open ground and in a lane, the
 * nearest step that shows `DRIVEN.seconds` of the pace across the screen, but never one where the trap
 * is under `DRIVEN.trapCss` CSS pixels, nor one further out than the floor's window holds
 * (`furthestNear`), nor one nearer than the screen's own (`natural`); on a road, `ROAD_STEP`, or the
 * furthest near step until there is one.
 */
export function drivingStep(
  ground: "road" | "lane" | "off",
  screen: { readonly w: number; readonly h: number; readonly dpr: number },
  win: { readonly w: number; readonly h: number },
): number {
  const furthest = furthestNear(screen.w, screen.h, win);
  if (ground === "road") return ROAD_STEP ?? furthest;
  const trap = Math.ceil((DRIVEN.trapCss / DRIVEN.trapArt) * screen.dpr - 1e-9);
  const wide = Math.floor(screen.w / (DRIVEN.seconds * DRIVE[ground]));
  return Math.min(natural(screen.w, screen.h), Math.max(furthest, trap, wide));
}

/**
 * A step of zoom in the country (a yard on its site): a near step whose view the floor's window cannot
 * hold with room to paint ahead (under `nearest`, `furthestNear`) is not stood at. Zoomed out past
 * `nearest` (from `last`, the step stood at before), the view goes on to the first step of the plan,
 * where a yard with plan steps (`far`) has them; zoomed back in, or with none, it stands at `nearest`.
 */
export const countryStep = (step: number, last: number, far: number, nearest: number): number =>
  step < 1 || step >= nearest ? step : step < last && far > 0 ? 0 : nearest;

/**
 * How many times a trouble mark is enlarged at a size drawn. The view used to stop at a third of
 * `base`: down to there a mark is its own size, and further out it grows so that it is at least as
 * big on the screen as it was at that third.
 */
export const markSize = (base: number, z: number): number => Math.ceil(Math.ceil(base / 3) / z);

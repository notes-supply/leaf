/**
 * How big the yard is drawn. The picture is a whole number of screen pixels to each of the yard's:
 * the size that suits the screen, and the steps over or under it the member has asked for. Past one
 * screen pixel for each of the yard's there are two steps more, where the yard is drawn as a plan
 * (`plan.ts`) at a whole number of screen pixels to a tile. The camera zooms within these steps,
 * and the screen's record keeps them, so neither asks for a step the other would not take.
 */

import type { Yard } from "@sequoia-leaf/factory";
import { clamp } from "@sequoia-leaf/kit/util.ts";
import { mapShape, REGION } from "@sequoia-leaf/land";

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
 * The rung a trap is driven on, the country's first far rung (a yard on its site, and you out of its
 * gate): a tile `D` screen pixels, the land one tile a texel enlarged `D` times, `D` the screen's
 * shorter side over 220, whole, from 4 to 6: 4 on 1440 by 900, 5 on a phone 1081 pixels wide, 6 on
 * 2560 by 1440. At a road's pace (1,152 art pixels a second) the screen is crossed in four to six seconds.
 */
export const drivingPx = (cw: number, ch: number): number => clamp(Math.round(Math.min(cw, ch) / 220), 4, 6);

/**
 * The country's far rungs, in screen pixels a tile: the one a trap is driven on (`drivingPx`), then
 * 2, and each half the one before, out to the first that shows the whole country on a screen of `cw`
 * by `ch`, or a pixel a texel of the country's far map, whichever comes first. At the driving rung and 2 the yard is its plan on the land's own tiles; at 1 down to a
 * quarter the town round it and its sites; further out the country, its towns and its roads (`map/`).
 */
export function countryFar(cw: number, ch: number): number[] {
  const out = [drivingPx(cw, ch)];
  for (let px = 2; out.length < 16; px /= 2) {
    out.push(px);
    if (REGION * px <= Math.max(cw, ch) || px <= FURTHEST) break;
  }
  return out;
}

/** No rung is further out than a pixel a texel of the country's far map, the finest picture of the whole country Leaf gives: a small screen pans the country there. */
const FURTHEST = 1 / mapShape("region", { x: 0, y: 0 }).tiles;

/** A ladder's far rungs: a yard alone's plan steps, or the country's. */
export type FarRungs = readonly number[];

/**
 * The step drawn for so many steps from `base`: a whole number of screen pixels to each of the
 * yard's, out as far as one; then as many steps of the plan as `far` allows (0, then -1); and no
 * further in or out than `ZOOM` allows.
 */
export const zoomFor = (base: number, steps: number, far = 0, rungs: FarRungs = FAR): number =>
  clamp(base + steps, Math.max(1 - Math.min(far, rungs.length), base - ZOOM.out), base + ZOOM.in);

/** How many screen pixels to a tile a step is drawn at, on a ladder whose far rungs are `rungs`. */
export const tilePx = (step: number, rungs: FarRungs = FAR): number =>
  step >= 1 ? step * 16 : (rungs[-step] ?? rungs.at(-1) ?? 4);

/** What a rung of the country's ladder shows, for the mark that says where you are: your yard, it on its site, the town, the country. */
export type Rung = "yard" | "site" | "town" | "country";
export const rungOf = (px: number): Rung => (px >= 16 ? "yard" : px >= 2 ? "site" : px >= 1 / 4 ? "town" : "country");

/**
 * Where the camera's corner goes when the scale changes from `k0` to `k1` (the yard's pixels to a CSS
 * pixel), so that the point of the yard under `about` (CSS pixels from the screen's corner) stays under
 * it: the place under the pointer is the same place before and after, at every rung.
 */
export const anchored = (
  cam: { readonly x: number; readonly y: number },
  k0: number,
  k1: number,
  about: { readonly x: number; readonly y: number },
): { readonly x: number; readonly y: number } => ({ x: cam.x + about.x * (k0 - k1), y: cam.y + about.y * (k0 - k1) });

/** CSS pixels of a wheel's scroll a rung takes: a trackpad's flick is many small scrolls, a mouse wheel's turn a rung whole. */
export const WHEEL_RUNG = 100;
/** Milliseconds a rung of the wheel takes at least: what comes faster is let go, past one rung waiting. */
export const RUNG_MS = 90;

/** A wheel's scroll gathered so far (CSS pixels, out positive) and when it last took a rung. */
export interface Gathered {
  readonly held: number;
  readonly at: number;
}

/**
 * A wheel's scroll at `t` gathered into whole rungs (negative out): a line counts as 40 pixels and a
 * page as 800, a turn of a mouse wheel (lines, or 50 pixels and more at once) as a rung whole. Turning
 * the other way starts again; never more than one rung waits, and a rung comes at most each
 * `RUNG_MS`, so a trackpad's flood takes as many rungs as the hand moved and no more.
 */
export function wheelStep(w: Gathered, deltaY: number, mode: number, t: number): Gathered & { readonly rungs: number } {
  const px = deltaY * (mode === 1 ? 40 : mode === 2 ? 800 : 1);
  const step = mode !== 0 || Math.abs(px) >= 50 ? Math.sign(px) * WHEEL_RUNG : px;
  const gathered = clamp(Math.sign(step) === Math.sign(w.held) ? w.held + step : step, -WHEEL_RUNG, WHEEL_RUNG);
  if (Math.abs(gathered) < WHEEL_RUNG || t - w.at < RUNG_MS) return { rungs: 0, held: gathered, at: w.at };
  return { rungs: -Math.sign(gathered), held: 0, at: t };
}

/** How far fingers spread (or close) for a rung: by a third near, as a yard alone has it; by the rung's own doubling far out (its square root, half way). */
export const pinchRung = (z: number): number => (z < 1 ? Math.SQRT2 : 1.3);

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

/** How many tiles across and down the plots a yard owns reach, end to end: its plan's steps go out as far as it takes to show them (`farSteps`). */
export function ownedSpan(y: Yard): { w: number; h: number } {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = 0;
  let y1 = 0;
  for (const plot of y.land.plots) {
    if (!y.plots.includes(plot.plot)) continue;
    x0 = Math.min(x0, plot.x);
    y0 = Math.min(y0, plot.y);
    x1 = Math.max(x1, plot.x + plot.w);
    y1 = Math.max(y1, plot.y + plot.h);
  }
  return { w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

/**
 * The step of the country's ladder a trap is driven on: its first far rung (`drivingPx`), which draws
 * the land live with movers as markers (`map/`), and where the view goes with the trap you drive on the
 * screen's grid, as near (`camera.ts`).
 */
export const DRIVING_STEP = 0;

/**
 * The step a road between towns is driven at: the driving rung (`DRIVING_STEP`, a tile 4 to 6 screen
 * pixels, you and other people as markers). At a road's pace (72 tiles a second) a road cannot be
 * driven near in. The view goes with the trap there, on the screen's grid, and eases out and back in a
 * second (`camera.ts`), once the rung's first picture is drawn (`under.ts`, `rungWaits`).
 */
export const ROAD_STEP: number = DRIVING_STEP;

/**
 * The step a road between towns is driven at now (`ROAD_STEP`; a test or a review page may set another,
 * or none, for the furthest near step), and whether the view is at it (or going out to it) just now
 * (`atRung`, the camera's): there a road is held more strongly as it is driven (`figure/reins.ts`).
 */
export const drivenRoad: { step: number | null; atRung: boolean } = { step: ROAD_STEP, atRung: false };

/** A step of the zoom as the page draws it: screen pixels a tile, what draws its ground, and whether movers on it are markers. */
export interface Step {
  readonly px: number;
  /**
   * "art": the yard and the country in the game's own pictures (`scene.ts`); "plan": a yard alone's
   * plan (`far.ts`); "map": in the country, the yard's plan on the land's own tiles and further out the
   * country's map (`map/country.ts`).
   */
  readonly ground: "art" | "plan" | "map";
  /** Whether you, your trap and other people are markers of a fixed size facing the way they go (`map/markers.ts`), not figures. */
  readonly markers: boolean;
}

/** Step `step` (whole: 1 and up near, 0 and down far) of a ladder whose far rungs are `rungs`, in the country or for a yard alone. */
export function stepOf(step: number, rungs: FarRungs, country: boolean): Step {
  const px = tilePx(step, rungs);
  if (step >= 1) return { px, ground: "art", markers: false };
  return { px, ground: country ? "map" : "plan", markers: country };
}

/**
 * The step the trap is driven at on its ground (`DRIVE`'s paces), for a screen `w` by `h` of its own
 * pixels, `dpr` of them to a CSS pixel, the floor's window `win`: on open ground and in a lane, the
 * nearest step that shows `DRIVEN.seconds` of the pace across the screen, but never one where the trap
 * is under `DRIVEN.trapCss` CSS pixels, nor one further out than the floor's window holds
 * (`furthestNear`), nor one nearer than the screen's own (`natural`); on a road, `road` (`ROAD_STEP`),
 * or the furthest near step where none is given.
 */
export function drivingStep(
  ground: "road" | "lane" | "off",
  screen: { readonly w: number; readonly h: number; readonly dpr: number },
  win: { readonly w: number; readonly h: number },
  road: number | null = ROAD_STEP,
): number {
  const furthest = furthestNear(screen.w, screen.h, win);
  if (ground === "road") return road ?? furthest;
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

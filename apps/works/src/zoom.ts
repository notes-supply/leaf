/** Camera scales in device pixels per art pixel. Saved yard zooms are offsets
 * from the screen's natural scale. The map adds its own stops past the yard. */

import type { Yard } from "@sequoia-leaf/factory";
import { clamp } from "@sequoia-leaf/kit/util.ts";
import { mapShape, REGION } from "@sequoia-leaf/land";
import { SIZE } from "@sequoia-leaf/world";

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

/**
 * The map's far rests, in screen pixels a tile: from the plan's 8, each power of two and three quarters of it, while
 * the world (`side` tiles a side: the made box's longer, `SIZE` for the first region alone) is wider than a screen of
 * `cw` by `clear` shows, and last the rest that shows all of it there. None between 16 and 8, where the yards are drawn from pictures kept at 8 (`scene.ts`).
 */
/**
 * Where the camera's corner rests along one axis (the yard's pixels): over the ground from `g0`, `g` long, in a view
 * `view` long, the interface covering `before` and `after` of it at its ends. Within the ground and the light past it
 * where the ground is larger than what the interface leaves free; else the ground in the middle of what is left free,
 * so nothing of it is under the interface and no band of dusk is on one side only.
 */
export function boundCorner(at: number, g0: number, g: number, view: number, before: number, after: number): number {
  const [lo, hi] = [g0 - before, g0 + g + after - view];
  return hi < lo ? (lo + hi) / 2 : clamp(at, lo, hi);
}

/**
 * Where on a new ladder of `rests` a view standing at `z` stands, when what the interface covers changes and the
 * ladder's far end with it: on the same rest where the ladder still has it, else on the whole world (it stood on the
 * whole world, or on a rest the whole world is now past). As steps from `at`, the size that suits the screen.
 */
export const keptStep = (rests: readonly number[], at: number, z: number): number => Math.max(0, rests.indexOf(z)) - at;

export function mapFar(cw: number, clear: number, side = SIZE): number[] {
  // A closing iframe can already be smaller than its controls. A negative
  // target would leave the loop halving zero forever.
  const whole = Math.max(1, Math.min(cw, clear)) / side;
  const out: number[] = [];
  // Even a single pixel covers a world up to 2³² tiles across in 35 halvings.
  for (let level = 0; level < 35; level++) {
    const px = 8 / 2 ** level;
    if (px <= whole) break;
    out.push(px, px * 0.75);
  }
  return [...out.filter((px) => px > whole), whole];
}

// Eight steps per doubling at building scales. Land on whole pixels along
// the way, and never jump more than 12.5% in one turn of the wheel.
const NEAR_RESTS = Array.from({ length: 40 }, (_, i) => {
  const scale = i + 1;
  const count = scale < 2 ? 8 : scale < 4 ? 4 : scale < 8 ? 2 : 1;
  return Array.from({ length: count }, (_, n) => scale + n / count);
}).flat();

export const countryRests = (far: readonly number[], closest: number): number[] => [
  ...far.map((px) => px / 16).toReversed(),
  ...NEAR_RESTS.filter((z) => z <= closest),
];

/** A phone can shrink even the largest floor to fit. These are still live
 * building scales, including below one pixel. Leave one tile either side
 * of the floor and a little extra headroom for the high wall. */
export function floorRests(w: number, h: number, width: number, height: number, closest: number) {
  const fit = Math.min(width / ((w + 2) * 16), height / ((h + 3) * 16));
  const rests = countryRests([], closest);
  for (let z = 1; z > fit && z > 0.375;) {
    z -= z > 0.5 ? 1 / 16 : 1 / 32;
    rests.unshift(z);
  }
  const at = Math.max(
    0,
    rests.findLastIndex((z) => z <= fit),
  );
  return { rests, at, base: rests[at] ?? 1 };
}

/** Screen pixels to a yard's pixel at so many steps from `base` on a yard alone's ladder (`zoomFor`, `far` plan steps). */
export function yardZoom(base: number, steps: number, far: number): number {
  const z = zoomFor(base, steps, far);
  // A narrower screen may move a saved fractional zoom out onto the plan.
  return z >= 1 ? z : tilePx(Math.round(z)) / 16;
}

/**
 * The kept zoom is the yard's: steps on a yard alone's ladder, as the member had it before the country. The country's
 * step (from `at`, its size that suits the screen, on `rests`) for a yard opened at `steps`: the rest the yard alone
 * drew it at, or the nearest closer, and never further out than `furthest` (screen pixels to a yard's pixel), where
 * the yard is still itself, not the map.
 */
export function countryStepFor(
  rests: readonly number[],
  at: number,
  base: number,
  steps: number,
  far: number,
  furthest: number,
): number {
  const z = Math.max(yardZoom(base, steps, far), furthest);
  const i = rests.findIndex((r) => r >= z - 1e-9);
  return (i < 0 ? rests.length - 1 : i) - at;
}

/** The yard's step (from `base`, `far` plan steps) to keep for the country's zoom `z`: the furthest out drawn at `z` or closer. */
export function yardStepFor(base: number, z: number, far: number): number {
  if (z >= 1) return clamp(z - base, -ZOOM.out, ZOOM.in);
  for (let s = -ZOOM.out; s <= ZOOM.in; s++)
    if (yardZoom(base, s, far) >= z - 1e-9) return zoomFor(base, s, far) - base;
  return ZOOM.in;
}

/** A ladder's far rungs: a yard alone's plan steps, or the country's. */
export type FarRungs = readonly number[];

/**
 * The step drawn for so many steps from `base`: a whole number of screen pixels to each of the
 * yard's, out as far as one; then as many steps of the plan as `far` allows (0, then -1); and no
 * further in or out than `ZOOM` allows.
 */
export const zoomFor = (base: number, steps: number, far = 0, rungs: FarRungs = FAR): number =>
  clamp(base + steps, Math.max(1 - Math.min(far, rungs.length), base - ZOOM.out), base + ZOOM.in);

/**
 * The zoom a yard opens at, from the zoom kept (`zAt` gives a step's screen pixels to a yard's pixel): never on its
 * plan or further out (under one), where nothing of the yard moves and a member takes it for dead; there, the
 * screen's own size. A member may still zoom out to the plan; it is only never where a yard opens.
 */
export const openingZoom = (kept: number, zAt: (steps: number) => number): number => (zAt(kept) < 1 ? 0 : kept);

/** How many screen pixels to a tile a step is drawn at, on a ladder whose far rungs are `rungs`. */
export const tilePx = (step: number, rungs: FarRungs = FAR): number =>
  step >= 1 ? step * 16 : (rungs[-step] ?? rungs.at(-1) ?? 4);

/** What a rung of the country's ladder shows, for the mark that says where you are: your yard, it on its site, the town, the country. */
export type Rung = "yard" | "site" | "town" | "country";
export const rungOf = (px: number): Rung => (px >= 16 ? "yard" : px >= 2 ? "site" : px >= 1 / 4 ? "town" : "country");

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

/**
 * How many times a trouble mark is enlarged at a size drawn. The view used to stop at a third of
 * `base`: down to there a mark is its own size, and further out it grows so that it is at least as
 * big on the screen as it was at that third.
 */
export const markSize = (base: number, z: number): number => Math.ceil(Math.ceil(base / 3) / z);

/**
 * Going to a rung of the country's ladder (`camera.ts` moves there, `stepTo`): the bar's plates
 * (`ui/rungs.ts`) and the Map key, and the movement's `drivingStep` easing out to the rung a trap is
 * driven on (`DRIVING_STEP`) and back.
 */
import type { Pt } from "@sequoia-leaf/kit/util.ts";

import { holdView, inset, look, rungNow, stepTo } from "./camera.ts";
import { youAt } from "./figure/you.ts";
import { rungHooks } from "./ui/rungs.ts";
import { countryFar, DRIVING_STEP, type Rung } from "./zoom.ts";

/** The screen's size in device pixels. */
const screen = (): [number, number] => {
  const dpr = window.devicePixelRatio || 1;
  return [Math.round(window.innerWidth * dpr), Math.round(window.innerHeight * dpr)];
};

/**
 * Whether the view is a map, at the Town or Country rung: a press there shows what is under it on a
 * card and never moves you (`map-press.ts`), and a finger's drag looks about the map, never steering
 * (`input.ts`). The rung a trap is driven at (the Site rung) and nearer are not.
 */
export const atMap = (): boolean => {
  const r = rungNow();
  return r === "town" || r === "country";
};

/** The middle of what the interface leaves clear on the screen, CSS pixels: where `look` puts what it looks at. */
export const clearMiddle = (): Pt => ({
  x: (inset.left + window.innerWidth - inset.right) / 2,
  y: (inset.top + window.innerHeight - inset.bottom) / 2,
});

/**
 * Goes to a rung, about you: the yard at the near step left for the far rungs; the site at the driving
 * rung, the town at half a pixel a tile, the country at the furthest the screen goes to, each with you
 * in its middle: you are brought to the middle of what is clear, and the step is taken about it, so you
 * are in view at the far rungs whatever the view held before (never an empty corner of the sea).
 */
export function zoomToRung(r: Rung): void {
  const far = countryFar(...screen());
  if (r === "yard") return stepTo("near", null);
  const c = youAt();
  if (c !== null) look(c.x, c.y, true);
  stepTo(r === "site" ? DRIVING_STEP : r === "town" ? -far.indexOf(1 / 2) : 1 - far.length, clearMiddle());
}

/**
 * Eases the view to a step of the ladder (`DRIVING_STEP`, or `"near"`, the near step left for the far
 * rungs) about the mover (CSS pixels) over `ms`: the movement's `drivingStep` going out to the driving
 * rung on a road between towns, and back in after.
 */
export const easeTo = (step: number | "near", about: Pt, ms: number): void => stepTo(step, about, ms);

// The bar that says where the view is on the ladder presses through here.
Object.assign(rungHooks, { to: zoomToRung, back: () => holdView(true), now: rungNow });

/**
 * Going to a rung of the country's ladder (`camera.ts` moves there, `stepTo`): the bar's plates
 * (`ui/rungs.ts`) and the Map key, and the movement's `drivingStep` easing out to the rung a trap is
 * driven on (`DRIVING_STEP`) and back.
 */
import type { Pt } from "@sequoia-leaf/kit/util.ts";

import { holdView, rungNow, stepTo, stepToYou } from "./camera.ts";
import { rungHooks } from "./ui/rungs.ts";
import { countryFar, DRIVING_STEP, type Rung } from "./zoom.ts";

/** The screen's size in device pixels. */
const screen = (): [number, number] => {
  const dpr = window.devicePixelRatio || 1;
  return [Math.round(window.innerWidth * dpr), Math.round(window.innerHeight * dpr)];
};

/**
 * Goes to a rung, about you: the yard at the near step left for the far rungs; the site at the driving
 * rung, the town at half a pixel a tile, the country at the furthest the screen goes to, each with you
 * brought to its middle (`stepToYou`).
 */
export function zoomToRung(r: Rung): void {
  const far = countryFar(...screen());
  if (r === "yard") stepTo("near", null);
  else stepToYou(r === "site" ? DRIVING_STEP : r === "town" ? -far.indexOf(1 / 2) : 1 - far.length);
}

/**
 * Eases the view to a step of the ladder (`DRIVING_STEP`, or `"near"`, the near step left for the far
 * rungs) about the mover (CSS pixels) over `ms`: the movement's `drivingStep` going out to the driving
 * rung on a road between towns, and back in after.
 */
export const easeTo = (step: number | "near", about: Pt, ms: number): void => stepTo(step, about, ms);

// The bar that says where the view is on the ladder presses through here.
Object.assign(rungHooks, { to: zoomToRung, back: () => holdView(true), now: rungNow });

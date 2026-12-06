/**
 * The wheel and the pinch as rungs of the zoom (`camera.ts`): a yard alone steps once for each turn of
 * the wheel and each third the fingers spread, as it always has; in the country a wheel's scroll is
 * gathered into rungs (`wheelStep`) and a pinch takes as many as the fingers moved (`pinchRung`).
 */
import { inCountry, zoom } from "./camera.ts";
import { S } from "./state.ts";
import { type Gathered, pinchRung, wheelStep } from "./zoom.ts";

/** A wheel's scroll gathered into rungs, in the country (`wheelStep`). */
const wheel: { now: Gathered } = { now: { held: 0, at: -Infinity } };

/** The wheel turned over a CSS pixel at `t`: a yard alone steps once for each turn, as it always has; in the country it is gathered into rungs. */
export function wheeled(deltaY: number, mode: number, x: number, y: number, t: number): void {
  if (!inCountry()) {
    zoom(deltaY < 0 ? 1 : -1, x, y);
    return;
  }
  const w = wheelStep(wheel.now, deltaY, mode, t);
  wheel.now = w;
  if (w.rungs !== 0) zoom(w.rungs, x, y);
}

/**
 * Fingers that were `from` apart are `dist` apart about (`cx`, `cy`): the rungs they spread or closed
 * by are taken, and gives how far apart they count as now. A yard alone takes one step a third at most
 * and starts again from where the fingers are, as it always has; in the country as many rungs as the
 * fingers moved (`pinchRung`), what is left over kept for the next.
 */
export function pinched(from: number, dist: number, cx: number, cy: number): number {
  if (!inCountry()) {
    if (dist > from * 1.3 && zoom(1, cx, cy)) return dist;
    if (dist < from / 1.3 && zoom(-1, cx, cy)) return dist;
    return from;
  }
  let d = from;
  // A pinch takes a few rungs at most in one move of the fingers.
  for (let k = 0; k < 8; k++) {
    const t = pinchRung(S.view.z);
    if (dist > d * t && zoom(1, cx, cy)) d *= t;
    else if (dist < d / t && zoom(-1, cx, cy)) d /= t;
    else break;
  }
  return d;
}

/** The wheel and the pinch as steps of the zoom (`camera.ts`): a step for each turn of the wheel and each third the fingers spread. */
import { zoom } from "./camera.ts";

/** The wheel turned over a CSS pixel: a step for each turn. */
export function wheeled(deltaY: number, x: number, y: number): void {
  zoom(deltaY < 0 ? 1 : -1, x, y);
}

/**
 * Fingers that were `from` apart are `dist` apart about (`cx`, `cy`): a step a third at most, and gives
 * how far apart they count as now, starting again from where the fingers are once it steps.
 */
export function pinched(from: number, dist: number, cx: number, cy: number): number {
  if (dist > from * 1.3 && zoom(1, cx, cy)) return dist;
  if (dist < from / 1.3 && zoom(-1, cx, cy)) return dist;
  return from;
}

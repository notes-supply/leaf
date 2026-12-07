/**
 * What of the interface stands over the map at the far rungs (`far.ts`): the rung bar, the purse, the
 * corner's buttons and the books' column, the country's bar, and the key to the outlines, each where it
 * shows on the screen, in the picture's pixels (the screen's own). The map's names keep clear of them
 * (`map/plates.ts`, `clearOf`): a name is never under the interface.
 */
import type { Box } from "@sequoia-leaf/kit/place.ts";

import type { Bounds } from "../map/zoom.ts";
import { shows } from "./rungs.ts";

/**
 * The parts of the interface over the map, by their selectors: each compact, never the width of the
 * screen (a name moved aside out of one stays on it). The column down the side by its buttons, each
 * where it shows: the corner's row on a large screen, its column on a phone.
 */
const OVER_MAP = "nav.rungs, #purse, #side button, #abroad, .outline-key";

/** Where the parts of the interface over the map show now, in CSS pixels; none that is not shown: what a place's card keeps clear of (`ui/place-card.ts`). */
export function coverBoxes(): Box[] {
  return [...document.querySelectorAll(OVER_MAP)].flatMap((e): Box[] => {
    if (!(e instanceof HTMLElement) || !shows(e, (s) => getComputedStyle(s).visibility)) return [];
    const r = e.getBoundingClientRect();
    return r.width === 0 || r.height === 0 ? [] : [{ x: r.left, y: r.top, w: r.width, h: r.height }];
  });
}

/** Where the parts of the interface over the map show now, in the screen's own pixels: what the map's names keep clear of. */
export function mapCovers(): Bounds[] {
  const dpr = window.devicePixelRatio || 1;
  return coverBoxes().map((r) => ({ x0: r.x * dpr, y0: r.y * dpr, x1: (r.x + r.w) * dpr, y1: (r.y + r.h) * dpr }));
}

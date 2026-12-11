/**
 * What of the interface stands over the map at the far rungs (`far.ts`): the rung bar, the purse, the
 * corner's buttons and the books' column, the country's bar, and the key to the outlines, each where it
 * shows on the screen, in the picture's pixels (the screen's own). The map's names keep clear of them
 * (`map/plates.ts`, `clearOf`): a name is never under the interface. Read from the page once, and again
 * only once the interface has changed (`coversMoved`: measured again, the rung changed, a fade ended,
 * the key folded), never each frame.
 */
import type { Box } from "@sequoia-leaf/kit/place.ts";

import type { Bounds } from "../map/zoom.ts";

/** What of an element tells whether it shows. */
interface Panel {
  readonly hidden: boolean | string;
  getClientRects(): { readonly length: number };
}

/** Whether an element shows: not hidden, laid out, and not made invisible by its own style or its parents' (`visibility`: the far rungs, a page with no yard). */
export const shows = <E extends Panel>(e: E | null, visibility: (e: E) => string): e is E =>
  e !== null && e.hidden === false && e.getClientRects().length > 0 && visibility(e) !== "hidden";

/** What covers the map as last read (CSS pixels, and the screen's own at a pixel ratio), none once the interface has changed; how many times the page was read for it; and whether it changed since `coversChanged` was last asked. */
const kept: { css: Box[] | null; screen: { dpr: number; at: Bounds[] } | null; reads: number; moved: boolean } = {
  css: null,
  screen: null,
  reads: 0,
  moved: false,
};

/** The interface has changed (laid out again, the rung, a fade, the key): what covers the map is read again when next asked. */
export function coversMoved(): void {
  kept.css = null;
  kept.screen = null;
  kept.moved = true;
}

/** Whether what covers the map changed since this was last asked: what keeps clear of it is placed again, once the page is laid out (`ui/rungs.ts`, `measureRung`). */
export function coversChanged(): boolean {
  const was = kept.moved;
  kept.moved = false;
  return was;
}

/** How many times what covers the map has been read from the page. */
export const coverReads = (): number => kept.reads;

/**
 * The parts of the interface over the map, by their selectors: each compact, never the width of the
 * screen (a name moved aside out of one stays on it). The column down the side by its buttons, each
 * where it shows: the corner's row on a large screen, its column on a phone.
 */
const OVER_MAP = "nav.rungs, #purse, #side button, #abroad, .outline-key, #cat";

/** Where the parts of the interface over the map show now, in CSS pixels; none that is not shown: what a place's card keeps clear of (`ui/place-card.ts`). */
export function coverBoxes(): Box[] {
  if (kept.css !== null) return kept.css;
  kept.reads++;
  kept.css = [...document.querySelectorAll(OVER_MAP)].flatMap((e): Box[] => {
    if (!(e instanceof HTMLElement) || !shows(e, (s) => getComputedStyle(s).visibility)) return [];
    const r = e.getBoundingClientRect();
    return r.width === 0 || r.height === 0 ? [] : [{ x: r.left, y: r.top, w: r.width, h: r.height }];
  });
  return kept.css;
}

/** Where the parts of the interface over the map show now, in the screen's own pixels: what the map's names keep clear of. */
export function mapCovers(): Bounds[] {
  const dpr = window.devicePixelRatio || 1;
  const had = kept.screen;
  if (had !== null && had.dpr === dpr && kept.css !== null) return had.at;
  const at = coverBoxes().map((r) => ({ x0: r.x * dpr, y0: r.y * dpr, x1: (r.x + r.w) * dpr, y1: (r.y + r.h) * dpr }));
  kept.screen = { dpr, at };
  return at;
}

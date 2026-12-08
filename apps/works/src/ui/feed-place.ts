/**
 * Where the corner feed stands at the far rungs (the owner's call of 12-08: it shows at every rung):
 * from its own corner, lifted clear of what covers the map (the ladder, the key, the country's bar:
 * `covers.ts`) and a place's card, as the map's names keep clear of them. Near in, the page's style
 * places it, as it always has.
 */
import type { Box } from "@sequoia-leaf/kit/place.ts";

import { coverBoxes } from "./covers.ts";

/** CSS pixels kept between the feed and what it keeps clear of. */
const GAP = 8;

const meets = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * The feed's corner (its left, and its bottom from the screen's top) for a feed `w` by `h` standing at
 * `x`, its foot at `foot`: lifted above each box it meets, nearest first, until it meets none or would
 * pass `top`; then beside the boxes it met, at its own foot, short of `right`. Null for nowhere clear.
 */
export function feedPlace(
  w: number,
  h: number,
  x: number,
  foot: number,
  avoid: readonly Box[],
  top: number,
  right = Infinity,
): { x: number; foot: number } | null {
  let y = foot;
  for (let k = 0; k <= avoid.length; k++) {
    const at = { x, y: y - h, w, h };
    const met = avoid.filter((b) => meets(at, b));
    if (met.length === 0) return { x, foot: y };
    y = Math.min(...met.map((b) => b.y)) - GAP;
    if (y - h < top) break;
  }
  // No room above: beside what it meets at its own foot.
  const besideX = Math.max(...avoid.filter((b) => meets({ x, y: foot - h, w, h }, b)).map((b) => b.x + b.w)) + GAP;
  const beside = { x: besideX, y: foot - h, w, h };
  return besideX + w > right || avoid.some((b) => meets(beside, b)) ? null : { x: besideX, foot };
}

/** Whether the feed stands where `placeFeed` put it, not where the page's style does. */
const placed = { on: false };

/** The feed placed at the far rungs, clear of what covers the map and a place's card; near in, as the page's style has it. */
export function placeFeed(): void {
  const f = document.querySelector<HTMLElement>("#feed");
  if (f === null) return;
  if (!document.body.classList.contains("far") || f.childElementCount === 0) {
    if (placed.on) Object.assign(f.style, { left: "", bottom: "" });
    placed.on = false;
    return;
  }
  const card = document.querySelector(".k-info:not([hidden])");
  const boxes: Box[] = [...coverBoxes()];
  if (card !== null) {
    const r = card.getBoundingClientRect();
    if (r.width > 0) boxes.push({ x: r.left, y: r.top, w: r.width, h: r.height });
  }
  const [x, foot] = [GAP * 2, window.innerHeight - GAP * 2];
  const at = feedPlace(f.offsetWidth, f.offsetHeight, x, foot, boxes, GAP * 2, window.innerWidth - GAP * 2);
  if (at === null) return;
  Object.assign(f.style, { left: `${Math.round(at.x)}px`, bottom: `${Math.round(window.innerHeight - at.foot)}px` });
  placed.on = true;
}

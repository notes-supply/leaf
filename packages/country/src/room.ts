/**
 * Room on a site: where a box a yard needs lies on its outline (`roomOn`), and the arrays a land is laid in (`Laying`).
 * A yard's land is laid round its box, `CLEAR` tiles of the outline all round it, within the box the world gives its yard
 * if that holds it, its depot as near the gate as it can be.
 */
import { LAND, type LandParts } from "@sequoia-leaf/factory";

import type { SiteGround } from "./ground.ts";

/** Tiles a yard's box keeps clear of the site's outline on every side. */
export const CLEAR = 4;

/** The arrays a land is made of, as a site's land fills them (`LandParts`), the box's width with them. */
export type Laying = Pick<LandParts, "w" | "deposit" | "water" | "trunk" | "plot"> & { readonly ford: Uint8Array };

/** Sums of a box of bytes from its corner, one row and column more than the box: what any rectangle of it holds, at once. */
function summed(inside: Uint8Array, w: number, h: number): Int32Array {
  const sum = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += inside[y * w + x] ?? 0;
      sum[(y + 1) * (w + 1) + x + 1] = row + (sum[y * (w + 1) + x + 1] ?? 0);
    }
  }
  return sum;
}

/**
 * Where a box of `w` by `h` tiles whose depot is `depot` from its corner lies on a site, its corner in the site's box, or
 * null where none does: wholly inside the outline with `clear` tiles all round (`CLEAR`; none on a home the yard stood
 * on, `SiteRule.home.back`); of the places that hold it, within the
 * box the world gives the site's yard if any does, the one whose depot is nearest the gate, then the furthest north and
 * west.
 */
export function roomOn(
  site: Pick<SiteGround, "w" | "h" | "inside" | "gate" | "yard">,
  box: { readonly w: number; readonly h: number; readonly depot: readonly [number, number] },
  clear: number = CLEAR,
): { readonly x: number; readonly y: number } | null {
  const { w, h, inside, gate, yard } = site;
  const sum = summed(inside, w, h);
  const at = (px: number, py: number): number => sum[py * (w + 1) + px] ?? 0;
  let best: { x: number; y: number; far: number; mine: boolean } | null = null;
  for (let y = clear; y + box.h + clear <= h; y++)
    for (let x = clear; x + box.w + clear <= w; x++) {
      const [x0, y0, x1, y1] = [x - clear, y - clear, x + box.w + clear, y + box.h + clear];
      if (at(x1, y1) - at(x0, y1) - at(x1, y0) + at(x0, y0) !== (x1 - x0) * (y1 - y0)) continue;
      const mine =
        yard !== undefined && x0 >= yard[0] && y0 >= yard[1] && x1 <= yard[0] + yard[2] && y1 <= yard[1] + yard[3];
      const far = (x + box.depot[0] - gate[0]) ** 2 + (y + box.depot[1] - gate[1]) ** 2;
      if (best === null || (mine && !best.mine) || (mine === best.mine && far < best.far)) best = { x, y, far, mine };
    }
  return best && { x: best.x, y: best.y };
}

/** The guild land's homestead box (its yard plot and first ring), from its corner: a new yard's first land lies there. */
const HOME = (() => {
  const ring1 = LAND.plots.filter((p) => p.ring <= 1);
  const [x0, y0] = [Math.min(...ring1.map((p) => p.x)), Math.min(...ring1.map((p) => p.y))];
  const [x1, y1] = [Math.max(...ring1.map((p) => p.x + p.w)), Math.max(...ring1.map((p) => p.y + p.h))];
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
})();

/** A new yard's box: the homestead's size, its depot where the guild land's lies in it. */
export const HOME_BOX = {
  w: HOME.w,
  h: HOME.h,
  depot: [LAND.depot[0] - HOME.x, LAND.depot[1] - HOME.y] as const,
} as const;

/**
 * The ring each tile of a new yard's site lies in, from its box's corner: the first ring whose box (the guild land's
 * ring boxes, round the homestead's) holds it, or 0 beyond the last. A natural plot takes its ring so (`site.ts`).
 */
export function ringBoxOf(corner: { readonly x: number; readonly y: number }): (x: number, y: number) => number {
  return (x, y) => {
    const [gx, gy] = [x - corner.x + HOME.x, y - corner.y + HOME.y];
    const k = RING_BOXES.findIndex(([x0, y0, x1, y1]) => gx >= x0 && gy >= y0 && gx < x1 && gy < y1);
    return k < 0 ? 0 : k + 1;
  };
}

/** Each ring's box on the guild land: the bounds of its plots of that ring and nearer. */
const RING_BOXES: readonly (readonly [number, number, number, number])[] = Array.from(
  { length: Math.max(...LAND.plots.map((p) => p.ring)) },
  (_, k) => {
    const ours = LAND.plots.filter((p) => p.ring <= k + 1);
    return [
      Math.min(...ours.map((p) => p.x)),
      Math.min(...ours.map((p) => p.y)),
      Math.max(...ours.map((p) => p.x + p.w)),
      Math.max(...ours.map((p) => p.y + p.h)),
    ] as const;
  },
);

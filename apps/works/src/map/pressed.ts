/**
 * The place pressed on the map, marked over it while its card is up, and the place a drive its card set
 * off goes to, while the bar says how far is left of it (`ui/place-card.ts`, drawn by
 * `far.ts`): a town's square ringed, a site's outline traced in the chooser's Picked colours (`fences.ts`'s
 * `picked`, cream), each edged in ink, so which place the card speaks of is never in doubt. The outline's
 * edges are worked out once, as it is pressed.
 */
import { CREAM, INK } from "@sequoia-leaf/kit/palette.ts";
import type { Pen } from "@sequoia-leaf/kit/pix.ts";
import type { Region } from "@sequoia-leaf/land";

import { fromCountry } from "../origin.ts";
import type { MapPlace } from "./country.ts";

/** A straight run of a site's outline, in tiles of the country: where it begins, how long, and whether it runs across. */
interface Run {
  readonly x: number;
  readonly y: number;
  readonly len: number;
  readonly across: boolean;
}

/** A place marked, and what marks it: a site's outline as runs, or a town's square (its middle and half its size, tiles). */
interface Mark {
  readonly place: MapPlace;
  readonly runs: readonly Run[];
  readonly square: { readonly x: number; readonly y: number; readonly w: number; readonly h: number } | null;
}

/** The places marked now: the one whose card is up, and the one a drive goes to (`ui/place-card.ts`). */
const marked: { now: readonly Mark[] } = { now: [] };

/** The places marked now, if any. */
export const markedPlaces = (): MapPlace[] => marked.now.map((m) => m.place);

/** The runs along one side of a site's outline: each row (or column) of tiles inside it whose neighbour that way is outside. */
function edges(inside: (x: number, y: number) => boolean, w: number, h: number): Run[] {
  const runs: Run[] = [];
  const sweep = (
    across: boolean,
    n: number,
    m: number,
    at: (i: number, j: number) => [number, number],
    step: [number, number],
  ): void => {
    for (let j = 0; j <= m; j++) {
      let start = -1;
      for (let i = 0; i <= n; i++) {
        const [x, y] = at(i, j);
        const edge = i < n && inside(x, y) !== inside(x - step[0], y - step[1]);
        if (edge && start < 0) start = i;
        if (!edge && start >= 0) {
          const [x0, y0] = at(start, j);
          runs.push({ x: x0, y: y0, len: i - start, across });
          start = -1;
        }
      }
    }
  };
  // Across: between row j-1 and row j; up and down: between column j-1 and column j.
  sweep(true, w, h, (i, j) => [i, j], [0, 1]);
  sweep(false, h, w, (i, j) => [j, i], [1, 0]);
  return runs;
}

/** What marks a place: a site's outline worked out from the plan, a town's square. */
function markOf(region: Region, place: MapPlace): Mark {
  if (place.is === "town") {
    const t = region.layout.towns[place.town];
    return { place, runs: [], square: t === undefined ? null : { x: t.x, y: t.y, w: t.square[0], h: t.square[1] } };
  }
  const p = place.site;
  const outline = region.layout.outline(p);
  const runs = edges((x, y) => x >= 0 && y >= 0 && x < p.w && y < p.h && outline.has(x, y), p.w, p.h);
  return { place, runs: runs.map((r) => ({ x: r.x + p.x, y: r.y + p.y, len: r.len, across: r.across })), square: null };
}

/** Marks places on the map (none: nothing marked), each worked out from the plan. */
export function markPlaces(region: Region | null, places: readonly MapPlace[]): void {
  marked.now = region === null ? [] : places.map((place) => markOf(region, place));
}

/** Marks a place pressed on the map, alone (none: nothing marked). */
export const markPlace = (region: Region | null, place: MapPlace | null): void =>
  markPlaces(region, place === null ? [] : [place]);

/**
 * The mark over the map, the yard's corner at (`dx`, `dy`) on the picture, `z` of its pixels to one of the
 * page's, `px` screen pixels to a pixel of the words: ink, then cream, `px` wide.
 */
export function drawMarked(g: Pen, dx: number, dy: number, z: number, px: number): void {
  const on = (tx: number, ty: number): { x: number; y: number } => {
    const at = fromCountry(tx * 16, ty * 16);
    return { x: Math.round(dx + at.x * z), y: Math.round(dy + at.y * z) };
  };
  const tile = 16 * z;
  for (const [col, out] of [
    [INK, px],
    [CREAM, 0],
  ] as const) {
    const w = px + 2 * out;
    for (const m of marked.now) {
      for (const r of m.runs) {
        const a = on(r.x, r.y);
        const len = Math.max(1, Math.round(r.len * tile));
        if (r.across) g.rect(a.x - out, a.y - Math.floor(w / 2), len + 2 * out, w, col);
        else g.rect(a.x - Math.floor(w / 2), a.y - out, w, len + 2 * out, col);
      }
      const q = m.square;
      if (q === null) continue;
      // A ring round the square, never smaller than a finger's mark far out.
      const [c, half] = [
        on(q.x + 0.5, q.y + 0.5),
        { w: Math.max(q.w * tile, 8 * px), h: Math.max(q.h * tile, 8 * px) },
      ];
      const [x0, y0, x1, y1] = [c.x - half.w - out, c.y - half.h - out, c.x + half.w + out, c.y + half.h + out];
      g.rect(x0, y0, x1 - x0, w, col);
      g.rect(x0, y1 - w, x1 - x0, w, col);
      g.rect(x0, y0, w, y1 - y0, col);
      g.rect(x1 - w, y0, w, y1 - y0, col);
    }
  }
}

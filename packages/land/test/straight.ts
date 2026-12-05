/**
 * The cut of a cell of the country as it was before it was made cheap (`wide.ts`): every tile of
 * the cell's box read from the land's own chunks and asked every question. For the tests, which
 * hold the cheap cut to it (`cut.test.ts`, `seeds.landing.ts`): it is what a cut means.
 */
import { type Cell, cutPoint, inside } from "../src/cells.ts";
import { type Cut, giveHoles, groundsOf, type Land, largest, mayHold, tight, type Town, vnoise } from "../src/index.ts";
import { apart } from "../src/noise.ts";
import { SECOND_REACH, WIDE, type WideKind, zoneAt } from "../src/wide.ts";

/** The cut of a cell as it was before it was made cheap: every tile of the cell's box read from the land's own chunks, and asked every question. */
export function straight(from: Land, cell: Cell, kind: WideKind, all: readonly Town[]): Cut | null {
  const { step, seed: own, least, most, soft } = WIDE[kind];
  const xs = cell.corners.map((p) => p.x);
  const ys = cell.corners.map((p) => p.y);
  const [x0, y0] = [
    Math.max(0, Math.floor(Math.min(...xs) / 16) * 16),
    Math.max(0, Math.floor(Math.min(...ys) / 16) * 16),
  ];
  const [w, h] = [Math.ceil((Math.max(...xs) + 1 - x0) / 16) * 16, Math.ceil((Math.max(...ys) + 1 - y0) / 16) * 16];
  const near = all.filter((t) => {
    const [dx, dy] = [Math.max(x0 - t.x, 0, t.x - (x0 + w)), Math.max(y0 - t.y, 0, t.y - (y0 + h))];
    return apart(dx, dy) < SECOND_REACH + 200;
  });
  const me = { x: cell.x, y: cell.y };
  const others = cell.across.map(([i, j]) => cutPoint(i, j, step, from.seed + own));
  const grounds = groundsOf(from, x0, y0, w, h);
  const keep = new Uint8Array(w * h);
  for (let ly = 0; ly < h; ly++)
    for (let lx = 0; lx < w; lx++) {
      const [x, y] = [x0 + lx, y0 + ly];
      if (!mayHold(from.parts, grounds[ly * w + lx])) continue;
      const margin = soft[0] + soft[1] * vnoise(x / 61, y / 61, from.seed + 470);
      if (others.every((o) => inside(x, y, me, o) > margin) && zoneAt(x, y, near, margin) === kind)
        keep[ly * w + lx] = 1;
    }
  const area = largest(keep, w, h);
  if (area < least || area > most) return null;
  const holed = giveHoles(keep, grounds, w, h, area, { most, parts: from.parts, needs: null });
  return tight(keep, x0, y0, w, h, holed.area, { kind, town: -1, cut: me, gate: null, way: [] });
}

/** A cut as text that is the same exactly when the parcel and every tile of its outline are. */
export const told = (cut: Cut | null): string =>
  cut === null ? "none" : `${JSON.stringify(cut.parcel)} ${Bun.hash(cut.outline.box()).toString(16)}`;

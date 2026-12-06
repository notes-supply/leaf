/**
 * The roads and lanes of the plan on the land's tiles, for the near map rungs to draw (`looks.ts`): a
 * road between towns three tiles wide, a lane one or two, stamped along their lines, so a driver tells
 * them apart at a glance and where a lane meets a road the two join.
 */
import type { Line } from "./lines.ts";

/** What way a tile is on, as its byte: none, a lane, a road. */
export const WAY = { none: 0, lane: 1, road: 2 } as const;

/** How far from a line, in tiles, a tile is on it: a road three tiles across, a lane one or two. */
const REACH = { road: 1.05, lane: 0.55 } as const;

/** The box a way stamps on, and what it stamps. */
interface Stamping {
  readonly out: Uint8Array;
  readonly x0: number;
  readonly y0: number;
  readonly w: number;
  readonly h: number;
}

/** Marks the tiles within `r` of a point `mark`, the wider way kept where two meet. */
function stamp(b: Stamping, px: number, py: number, r: number, mark: number): void {
  for (let ty = Math.ceil(py - r); ty <= Math.floor(py + r); ty++)
    for (let tx = Math.ceil(px - r); tx <= Math.floor(px + r); tx++) {
      const [i, j] = [tx - b.x0, ty - b.y0];
      if (i < 0 || j < 0 || i >= b.w || j >= b.h || Math.hypot(tx - px, ty - py) > r) continue;
      if ((b.out[j * b.w + i] ?? 0) < mark) b.out[j * b.w + i] = mark;
    }
}

/** Whether a segment passes near a box (within two tiles). */
const near = (a: { x: number; y: number }, c: { x: number; y: number }, b: Stamping): boolean =>
  Math.max(a.x, c.x) >= b.x0 - 2 &&
  Math.min(a.x, c.x) <= b.x0 + b.w + 2 &&
  Math.max(a.y, c.y) >= b.y0 - 2 &&
  Math.min(a.y, c.y) <= b.y0 + b.h + 2;

/** The ways on each tile of a box of tiles (`w` by `h` from `x0`, `y0`), row by row: the wider where two meet. */
export function waysIn(lines: readonly Line[], x0: number, y0: number, w: number, h: number): Uint8Array {
  const b: Stamping = { out: new Uint8Array(w * h), x0, y0, w, h };
  for (const l of lines) {
    const [mark, r] = l.kind === "road" ? [WAY.road, REACH.road] : [WAY.lane, REACH.lane];
    for (let k = 1; k < l.points.length; k++) {
      const [a, c] = [l.points[k - 1], l.points[k]];
      if (a === undefined || c === undefined || !near(a, c, b)) continue;
      const steps = Math.ceil(Math.hypot(c.x - a.x, c.y - a.y) * 2) + 1;
      for (let s = 0; s <= steps; s++)
        stamp(b, a.x + ((c.x - a.x) * s) / steps, a.y + ((c.y - a.y) * s) / steps, r, mark);
    }
  }
  return b.out;
}

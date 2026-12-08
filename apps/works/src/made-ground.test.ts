import { expect, test } from "bun:test";

import type { Box } from "./ground-source.ts";
import { partsIn, readBy } from "./made-ground.ts";

const f = Math.fround;
/** The art pixel the floor's shaders give a frame's pixel `i` along one side (`ART_HERE`), in the card's 32-bit floats. */
const artAt = (corner: number, i: number, scale: number, origin: number): number =>
  Math.floor(f(f(corner) + f(f(f(i + 0.5) / f(scale)) + f(origin))));

/** The views along a sweep of the camera across the guild's land, at each zoom and each fraction of an art pixel the camera can stand at, with the art pixels they miss among the parts `choose` makes. */
function missed(choose: (view: Box, bounds: Box) => Box[]): number {
  const bounds = { x: -56, y: -88, w: 2416, h: 1872 };
  let misses = 0;
  for (const scale of [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 16])
    for (const [w, h] of [
      [1600, 1000],
      [1599, 953],
      [3440, 1440],
      [1236, 2745],
    ] as const)
      // The picture's origin is whole screen pixels short of an art pixel (`resolution.offset`).
      for (let k = 0; k < Math.max(1, Math.ceil(scale - 1)); k++)
        for (let c = -400; c < 2500; c += 7) {
          const origin = k / scale;
          const view = { x: c, y: c - 300, w: w / scale, h: h / scale };
          const parts = choose(view, bounds);
          const covers = (lo: number, hi: number, at: (p: Box) => [number, number]): boolean =>
            lo > hi || (parts.some((p) => at(p)[0] <= lo) && parts.some((p) => at(p)[0] + at(p)[1] > hi));
          const x = [artAt(view.x, 0, scale, origin), artAt(view.x, w - 1, scale, origin)] as const;
          const y = [artAt(view.y, 0, scale, origin), artAt(view.y, h - 1, scale, origin)] as const;
          const xs = [Math.max(x[0], bounds.x), Math.min(x[1], bounds.x + bounds.w - 1)] as const;
          const ys = [Math.max(y[0], bounds.y), Math.min(y[1], bounds.y + bounds.h - 1)] as const;
          if (xs[0] > xs[1] || ys[0] > ys[1]) continue;
          if (!covers(...xs, (p) => [p.x, p.w]) || !covers(...ys, (p) => [p.y, p.h])) misses++;
        }
  return misses;
}

test("the parts made for a view hold every art pixel of the ground its frame reads, at every zoom and fraction of the camera", () => {
  expect(missed((view, bounds) => partsIn(readBy(view), bounds))).toBe(0);
  // The view alone misses the art pixel past its edge that the camera's fraction reads: the sweep finds it.
  expect(missed(partsIn)).toBeGreaterThan(0);
});

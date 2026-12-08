import { expect, test } from "bun:test";

import { SIZE } from "@sequoia-leaf/world";

import { KEPT_SIDE, keptSpan } from "./country.ts";

const f = Math.fround;
/** The art pixel the country's shaders give a frame's pixel `i` along one side (`WORLD_HERE`), in the card's 32-bit floats. */
const artAt = (c: number, size: number, scale: number, i: number): number =>
  Math.floor(f(f(f(c) + f(f(f(i + 0.5) - f(f(size) * 0.5)) / f(scale))) * 16));

/** The art pixels of the world read along a sweep of the camera, at each zoom close in, outside the tiles `span` chooses. */
function missed(span: typeof keptSpan): number {
  let misses = 0;
  for (const scale of [8, 10, 12, 16, 20, 24, 32, 40, 48, 64, 80, 128])
    for (const size of [191, 384, 953, 1000, 1440, 1600, 3440])
      for (let c = -40; c < SIZE + 40; c += 37.3) {
        const [t0, t1] = span(c, size, scale);
        for (const i of [0, size - 1]) {
          const a = artAt(c, size, scale, i);
          if (a < 0 || a >= SIZE * 16) continue;
          const t = Math.floor(a / KEPT_SIDE);
          if (t < t0 || t > t1) misses++;
        }
      }
  return misses;
}

test("the kept tiles chosen for a view hold every art pixel of the world its frame reads, at every zoom kept and fraction of the camera", () => {
  expect(missed(keptSpan)).toBe(0);
  // A choice that reads the view as half as wide leaves tiles out: the sweep finds them.
  expect(missed((c, size, scale) => keptSpan(c, size / 2, scale))).toBeGreaterThan(0);
});

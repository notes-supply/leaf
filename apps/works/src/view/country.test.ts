import { expect, test } from "bun:test";

import { SIZE } from "@sequoia-leaf/world";

import { KEPT_SIDE, keptSpan, phaseOf } from "./country.ts";

const f = Math.fround;
/** The world point a frame's pixel `i` along one side reads (`WORLD_HERE`), in the card's 32-bit floats. */
const worldAt = (c: number, size: number, scale: number, i: number): number =>
  f(f(c) + f(f(f(i + 0.5) - f(f(size) * 0.5)) / f(scale)));
/** The scale a view's tiles are made at, and where their pixels lie on its (`CountryView`). */
const madeAt = (c: number, size: number, scale: number): [number, number] => {
  const at = Math.min(16, scale);
  return [at, at < 16 ? phaseOf(c, size, at) : 0];
};
/** The tile pixel a frame's pixel `i` reads (`KEPT`). */
const pixelAt = (c: number, size: number, scale: number, i: number): number => {
  const [at, phase] = madeAt(c, size, scale);
  return Math.floor(f(f(worldAt(c, size, scale, i) * at) - f(phase)));
};

/** The tile pixels of the world read along a sweep of the camera, at each zoom close in, outside the tiles `span` chooses. */
function missed(span: typeof keptSpan): number {
  let misses = 0;
  for (const scale of [8, 10, 12, 16, 20, 24, 32, 40, 48, 64, 80, 128])
    for (const size of [191, 384, 953, 1000, 1440, 1600, 3440])
      for (let c = -40; c < SIZE + 40; c += 37.3) {
        const [at, phase] = madeAt(c, size, scale);
        const [t0, t1] = span(c, size, scale, at, phase);
        for (const i of [0, size - 1]) {
          const a = pixelAt(c, size, scale, i);
          if (a < 0 || a >= SIZE * at) continue;
          const t = Math.floor(a / KEPT_SIDE);
          if (t < t0 || t > t1) misses++;
        }
      }
  return misses;
}

test("the kept tiles chosen for a view hold every pixel of the world its frame reads, at every zoom kept and fraction of the camera", () => {
  expect(missed(keptSpan)).toBe(0);
  // A choice that reads the view as half as wide leaves tiles out: the sweep finds them.
  expect(missed((c, size, scale, at, phase) => keptSpan(c, size / 2, scale, at, phase))).toBeGreaterThan(0);
});

test("below 16 pixels a tile, each pixel of the frame reads its own pixel of a tile, at that pixel's middle", () => {
  for (const scale of [8, 10, 12])
    for (const size of [953, 1000, 1440, 2560])
      for (let c = 10; c < SIZE - 10; c += 41.7) {
        const [at, phase] = madeAt(c, size, scale);
        let last = Number.NEGATIVE_INFINITY;
        for (const i of [0, 1, 2, size >> 1, size - 2, size - 1]) {
          const t = f(f(worldAt(c, size, scale, i) * at) - f(phase));
          expect(Math.abs(t - Math.floor(t) - 0.5)).toBeLessThan(0.02);
          expect(Math.floor(t)).toBeGreaterThan(last);
          last = Math.floor(t);
        }
      }
});

test("a view on a 4K screen keeps its tiles and the ring round them at every step close in, 8 pixels a tile too", () => {
  for (const scale of [8, 16, 32])
    for (const [w, h] of [
      [2560, 1440],
      [3440, 1440],
      [3840, 2160],
    ] as const) {
      const [at, px] = madeAt(1234.5, w, scale);
      const [, py] = madeAt(2345.25, h, scale);
      const [x0, x1] = keptSpan(1234.5, w, scale, at, px);
      const [y0, y1] = keptSpan(2345.25, h, scale, at, py);
      expect((x1 - x0 + 3) * (y1 - y0 + 3)).toBeLessThanOrEqual(256);
    }
});

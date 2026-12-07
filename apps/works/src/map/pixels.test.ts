/**
 * Lamplight far out (`map/pixels.ts`): a light is drawn on every picture one of its pixels lands on,
 * so the map drawn in pieces (its tiles, `ahead.ts`) has every light the map drawn whole has.
 */
import { expect, test } from "bun:test";

import { glowRuns, lit } from "./pixels.ts";

/** Whether any pixel of a light about `at` of radius `r` lands on a picture `w` by `h`, by drawing it. */
function lands(at: { x: number; y: number }, r: number, w: number, h: number): boolean {
  let on = false;
  glowRuns(r, (x, y, n) => {
    const [x0, x1, py] = [at.x + x, at.x + x + n - 1, at.y + y];
    if (py >= 0 && py < h && x1 >= 0 && x0 < w) on = true;
  });
  return on;
}

test("a light is drawn on a picture wherever one of its pixels lands there, and nowhere it cannot", () => {
  const [w, h] = [256, 256];
  const missed: string[] = [];
  for (let r = 1; r <= 30; r += 0.05)
    for (let d = -40; d <= 40; d++)
      for (const at of [
        { x: d, y: 100 },
        { x: w - 1 + d, y: 100 },
        { x: 100, y: d },
        { x: 100, y: h - 1 + d },
      ]) {
        if (lands(at, r, w, h) && !lit(at, r, w, h)) missed.push(`r ${r.toFixed(2)} at ${at.x},${at.y}`);
        // Never one wholly off it, a pixel past its reach.
        if (Math.min(at.x, at.y) < -Math.max(2, Math.round(r)) - 1) expect(lit(at, r, w, h)).toBe(false);
      }
  expect(missed.slice(0, 5)).toEqual([]);
});

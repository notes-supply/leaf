/**
 * Lamplight far out (`map/pixels.ts`): a light is drawn on every picture one of its pixels lands on,
 * so the map drawn in pieces (its tiles, `ahead.ts`) has every light the map drawn whole has; and a
 * site far out drawn a piece at a time is its own picture, pixel for pixel.
 */
import { expect, test } from "bun:test";

import { site } from "../../test/country.ts";
import { glowRuns, lit, siteBox, sitePixels } from "./pixels.ts";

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

test("a site far out drawn a piece at a time is its own picture: every pixel the same, its fence at every depth", () => {
  const look = { fence: 0xff00_00ff, tint: 0x8000_ff00 };
  const wrong: string[] = [];
  for (const [w, h] of [
    [40, 28],
    [113, 77],
    [208, 208],
  ] as const) {
    const { parcel, outline } = site(32_001, 32_003, w, h);
    for (const s of [1, 1 / 2, 1 / 4, 1 / 8])
      for (const rim of [1, 2, 3]) {
        const b = siteBox(parcel, s);
        const whole = new Uint32Array(b.w * b.h);
        sitePixels(parcel, outline, s, look, rim, { x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h }, whole, b.w);
        // Pieces of odd sizes from a corner off the site's own, cutting through its fence.
        for (const side of [7, 37, 64]) {
          const pieces = new Uint32Array(b.w * b.h);
          for (let y = b.y - 3; y < b.y + b.h; y += side)
            for (let x = b.x - 5; x < b.x + b.w; x += side) {
              const piece = new Uint32Array(side * side);
              sitePixels(parcel, outline, s, look, rim, { x0: x, y0: y, x1: x + side, y1: y + side }, piece, side);
              piece.forEach((v, n) => {
                const [px, py] = [x + (n % side) - b.x, y + Math.floor(n / side) - b.y];
                if (v !== 0) pieces[py * b.w + px] = v;
              });
            }
          const differ = pieces.filter((v, n) => v !== whole[n]).length;
          if (differ > 0) wrong.push(`${w}x${h} at ${s} rim ${rim} in ${side}s: ${differ}`);
        }
        // And the site is there, fenced and tinted.
        if (!whole.includes(look.fence) || (Math.min(b.w, b.h) > 2 * rim + 1 && !whole.includes(look.tint)))
          wrong.push(`${w}x${h} at ${s} rim ${rim}: not drawn`);
      }
  }
  expect(wrong).toEqual([]);
});

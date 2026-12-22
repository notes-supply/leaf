import { describe, expect, test } from "bun:test";

import { headMark, MARKED_AT } from "./found.ts";

/** A view of a screen `cw` by `ch` device pixels, `dpr` of them to a CSS pixel, at `z` of them to an art pixel. */
const view = (cw: number, ch: number, dpr: number, z: number) => ({
  w: Math.ceil(cw / z),
  h: Math.ceil(ch / z),
  z,
  dpr,
});

describe("finding yourself", () => {
  test("the mark over your head: at the far near steps of a big screen and a phone, about as big on each; not nearer in", () => {
    // 2560 by 1440 at one device pixel to a CSS pixel: at 3 and 4 screen pixels an art pixel, not at 5 or 8.
    expect([3, 4, 5, 8].map((z) => headMark(view(2560, 1440, 1, z)))).toEqual([2, 1, 0, 0]);
    // A phone, 412 by 915 CSS pixels at 2.625: at 3, four times as large; not at 4.
    expect([3, 4].map((z) => headMark(view(1081, 2402, 2.625, z)))).toEqual([4, 0]);
    // On the screen, the mark's nine pixels are 36 to 54 CSS pixels wide.
    for (const [cw, ch, dpr, z] of [
      [2560, 1440, 1, 3],
      [2560, 1440, 1, 4],
      [1081, 2402, 2.625, 3],
    ] as const) {
      const css = (9 * headMark(view(cw, ch, dpr, z)) * z) / dpr;
      expect(css).toBeGreaterThanOrEqual(36);
      expect(css).toBeLessThanOrEqual(54);
    }
    expect(MARKED_AT).toBe(16);
  });
});

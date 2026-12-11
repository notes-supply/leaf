import { describe, expect, test } from "bun:test";

import { SIZE } from "@sequoia-leaf/world";
import { REGION, type XY } from "@sequoia-leaf/world/regions";

import { cellsIn, slotOf, windowFor, windowHolds } from "./cells.ts";

describe("the window of squares the card holds close in", () => {
  test("any view up to a square across fits the window chosen for it, and the window stays while it still holds the view", () => {
    for (let x = -3 * REGION; x < 3 * REGION; x += 211)
      for (const w of [40, 500, REGION]) {
        const view = { x, y: x * 0.7, w, h: w * 0.6 };
        const at = windowFor(null, view, 0);
        expect(windowHolds(at, view)).toBe(true);
        const nudged = { ...view, x: view.x + 7 };
        if (windowHolds(at, nudged)) expect(windowFor(at, nudged, 0)).toEqual(at);
      }
  });

  test("each square of a window has a slot of its own, and the first region's four squares lie where they always did", () => {
    for (const at of [
      [-3, 2],
      [0, 0],
      [5, -1],
    ] as XY[]) {
      const slots = cellsIn({ x: at[0] * REGION, y: at[1] * REGION, w: 2 * REGION, h: 2 * REGION }).map(slotOf);
      expect(slots.toSorted((a, b) => a - b)).toEqual([0, 1, 2, 3]);
    }
    // A tile's texel is its place in the repeating window: the first region's tiles are their own.
    for (const c of cellsIn({ x: 0, y: 0, w: SIZE, h: SIZE })) expect(slotOf(c)).toBe(c[0] + 2 * c[1]);
  });
});

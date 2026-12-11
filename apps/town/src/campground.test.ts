import { describe, expect, test } from "bun:test";

import type { Pt } from "@sequoia-leaf/kit/util.ts";

import { CAMP_GROUND, groundPixels, movedBox, wornPaths } from "./campground.ts";

const WHOLE = { x0: 0, y0: 0, x1: CAMP_GROUND.w, y1: CAMP_GROUND.h };
const HOME = wornPaths({ x: 196, y: 205 }, { x: 108, y: 130 });

describe("a camp's ground", () => {
  test("painted again where the fire or the cabin moved, it is the ground a camp come into with them there has", () => {
    const moves: readonly (readonly [Pt | null, Pt | null])[] = [
      [
        { x: 260, y: 270 },
        { x: 108, y: 130 },
      ],
      [{ x: 196, y: 205 }, null],
      [null, { x: 300, y: 200 }],
      [
        { x: 420, y: 410 },
        { x: 60, y: 150 },
      ],
    ];
    for (const [fire, door] of moves) {
      const now = wornPaths(fire, door);
      const box = movedBox(HOME, now);
      if (!box) throw new Error("nothing moved");
      const ground = groundPixels(WHOLE, 7, HOME);
      const part = groundPixels(box, 7, now);
      const wide = box.x1 - box.x0;
      for (let y = box.y0; y < box.y1; y++)
        ground.set(part.subarray((y - box.y0) * wide * 4, (y - box.y0 + 1) * wide * 4), (y * WHOLE.x1 + box.x0) * 4);
      expect(Buffer.from(ground).equals(Buffer.from(groundPixels(WHOLE, 7, now)))).toBe(true);
      // And less of it than the whole: a fire moved does not paint the meadow's far corner again.
      expect(wide * (box.y1 - box.y0)).toBeLessThan(WHOLE.x1 * WHOLE.y1);
    }
    expect(movedBox(HOME, HOME)).toBeNull();
  });
});

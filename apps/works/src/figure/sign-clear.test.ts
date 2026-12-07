/**
 * A claimed site's sign stands clear of an outpost's house (`sign-clear.ts`): where the sign beside the
 * gate would stand over the house's picture, it is moved out to the side of the house the gate is on;
 * where it stands clear already, it stays; a house's box is its picture's as the scene stands it.
 */
import { describe, expect, test } from "bun:test";

import { clearOfHouses, houseBox } from "./sign-clear.ts";

/** A sign 40 pixels wide standing on its middle, 22 tall. */
const SIGN = { w: 40, h: 22, ax: 20 };

describe("a claimed site's sign and an outpost's house", () => {
  test("a house's box is its picture's: 52 wide on the middle of its depot tile, 64 tall from two tiles below it", () => {
    expect(houseBox({ x: 100, y: 200 }, [10, 5])).toEqual({
      x0: 100 + 168 - 26,
      x1: 100 + 168 + 26,
      y0: 200 + 112 - 64,
      y1: 200 + 112,
    });
  });

  test("a sign that would stand over the house moves out to the side of the house its gate is on, its foot where it was", () => {
    const house = { x0: 100, x1: 152, y0: 40, y1: 104 };
    // The gate east of the house's middle: the sign goes east of the house.
    const east = clearOfHouses({ x: 140, y: 100 }, SIGN, [house]);
    expect(east.y).toBe(100);
    expect(east.x - SIGN.ax).toBeGreaterThanOrEqual(house.x1);
    // The gate west of it: west.
    const west = clearOfHouses({ x: 110, y: 100 }, SIGN, [house]);
    expect(west.x - SIGN.ax + SIGN.w).toBeLessThanOrEqual(house.x0);
  });

  test("a sign clear of every house stays where it stands", () => {
    const house = { x0: 100, x1: 152, y0: 40, y1: 104 };
    expect(clearOfHouses({ x: 300, y: 100 }, SIGN, [house])).toEqual({ x: 300, y: 100 });
    // Below the house's foot, by the sign's height, clear too.
    expect(clearOfHouses({ x: 126, y: 130 }, SIGN, [house])).toEqual({ x: 126, y: 130 });
  });
});

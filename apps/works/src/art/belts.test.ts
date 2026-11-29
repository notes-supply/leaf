/**
 * Lines of grades I to III are drawn exactly as they were before there were nine grades (commit
 * c5d11e7c, before #336): every arm shape, way, march step and paint of each, and grade I's button,
 * hashed byte for byte and pinned to that commit's painted with no studs (lines wear none now). Each
 * grade above III has a look of its own, and
 * a tunnel's hood turns Star only with the Star-iron grade.
 */
import { describe, expect, test } from "bun:test";

import { beltBytes, withKeptCanvases } from "../../test/belt-bytes.ts";
import * as belts from "./belts.ts";

/** Its own copy of `belts.ts`, whose kept tiles no other test's stand-in canvases painted. */
const own: typeof belts = await import(`./belts.ts?pin=${Date.now()}`);
import { hoodOf } from "./machines.ts";

/** `beltBytes` of each look, as c5d11e7c's `belts.ts` painted them with `marks = 0`. */
const BEFORE = {
  grade1: "ffbaa91439ab8f8c66c93cb35313e84696a0e002ce61c435ac813397ab1f810d",
  grade2: "b0a5ac997dd5fdf39c8e3567461c83c44bd8bf6c47da698a8839c2928441f6f9",
  grade3: "1c752f77d85d4d7d428346af1c68fe8ca69d114df6eb2c922529856ae0b3ec0e",
  button: "1a5b49050193683cb1f484c7296b43b45569951b86df155a0e5c263397b5bfab",
};

describe("a line's look", () => {
  test("grades I to III and grade I's button paint the bytes they painted before #336, less the studs", () => {
    const now = withKeptCanvases(() => ({
      grade1: beltBytes(own, { grade: 1 }),
      grade2: beltBytes(own, { grade: 2 }),
      grade3: beltBytes(own, { grade: 3 }),
      button: beltBytes(own, { tier: 1 }),
    }));
    expect(now).toEqual(BEFORE);
  });

  test("each grade from IV to IX has a look of its own", () => {
    const looks = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(belts.woodOf);
    expect(new Set(looks).size).toBe(9);
  });

  test("a tunnel's hood is the third grade's through grade VII and the Star look from grade VIII", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9].map(hoodOf)).toEqual([0, 1, 2, 2, 2, 2, 2, 3, 3]);
  });
});

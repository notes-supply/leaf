/**
 * Lines of grades I to III are drawn exactly as they were before there were nine grades (commit
 * c5d11e7c, before #336): every arm shape, way, march step and paint of each, and grade I's button,
 * hashed byte for byte and pinned to that commit's painted with no studs (lines wear none now). Each
 * grade above III has a look of its own, and
 * a tunnel's hood turns Star only with the Star-iron grade.
 */
import { describe, expect, test } from "bun:test";

import { SORTER } from "@sequoia-leaf/factory";
import { INK } from "@sequoia-leaf/kit/palette.ts";

import { beltBytes, withKeptCanvases } from "../../test/belt-bytes.ts";
import * as belts from "./belts.ts";

/** Its own copy of `belts.ts`, whose kept tiles no other test's stand-in canvases painted. */
const own: typeof belts = await import(`./belts.ts?pin=${Date.now()}`);
import { gradedTop, hoodOf } from "./hoods.ts";
import { LINE_LOOKS } from "./line-looks.ts";
import { chevron } from "./track.ts";

/** A tile's bytes as `withKeptCanvases` kept them. */
const stillBytes = (c: unknown): Uint8ClampedArray => {
  if (!(typeof c === "object" && c !== null && "bytes" in c && c.bytes instanceof Uint8ClampedArray))
    throw new Error("not kept");
  return c.bytes;
};
const rgbHex = (b: Uint8ClampedArray, at: number): string =>
  `#${[0, 1, 2].map((k) => (b[at + k] ?? 0).toString(16).padStart(2, "0")).join("")}`;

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

  test("a straight running east of grades IV to IX is its approved look (round 9), row for row at every step", () => {
    const wrong = withKeptCanvases(() => {
      const out: string[] = [];
      for (const [k, look] of LINE_LOOKS.entries())
        for (let step = 0; step < belts.STEPS; step++) {
          const bytes = stillBytes(own.beltTile(own.arms(2, 0, 1, 0), 0, step, own.woodOf(k + 4)));
          for (let v = 0; v < 16; v++)
            for (let u = 0; u < 16; u++) {
              const want =
                v === 0 || v === 15
                  ? null
                  : v === 1 || v === 14
                    ? INK
                    : look(u, v, step, (at = 0) => chevron(u, v, 0, step, at));
              const at = (v * 16 + u) * 4;
              const got = bytes[at + 3] === 0 ? null : rgbHex(bytes, at);
              if (got !== (want === null ? null : want.toLowerCase()))
                out.push(`grade ${k + 4} step ${step} (${u}, ${v})`);
            }
        }
      return out;
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  test("a sorter's board keeps the colours of the thing it shows at every grade", () => {
    // Its picture is handed back untouched; only a splitter's or joiner's arrowheads take a grade's light.
    const board = withKeptCanvases(() => document.createElement("canvas"));
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9].map((grade) => gradedTop(board, grade, SORTER) === board)).toEqual(
      Array.from({ length: 9 }, () => true),
    );
  });

  test("a tunnel's hood is in its run's era: wood, brass, iron to grade V, then electric, hull and Star track", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9].map(hoodOf)).toEqual([0, 1, 2, 2, 2, 4, 5, 6, 5]);
  });
});

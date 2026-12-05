import { describe, expect, test } from "bun:test";
/**
 * No seam of the grids the land is worked out on shows in it: the lattice's kept points never stand
 * in for one another, so a field read at a point of the lattice is that point's own; and no shore of
 * a lake and no bank of a river runs straight for more than 8 tiles, where lakes' squares meet the
 * land beside them and along rivers, on seed 7 and at the review's cases (the same test on four more
 * seeds is held at the landing, `seeds.landing.ts`). The two banks of a river are each their own, and
 * no rhythm can be counted along one; that the wave moves the bank alone, the deep water in a river's
 * middle as deep as by its channel's own edge, is looked for across every river of seed 7 at the
 * landing.
 */

import { bankAside } from "../src/cover.ts";
import { Fields, LATTICE, slotOf } from "../src/fields.ts";
import { Land, STARTER } from "../src/index.ts";
import { broad, hollows } from "../src/relief.ts";
import { noLake } from "../src/waters.ts";
import { longestStraight, smallBits } from "./check.ts";
import { bySeed } from "./regions.ts";
import { shoresHold } from "./seeded.ts";

const game = STARTER;
/** The land of every seed these tests read, each opened once: most are read by more than one test. */
const landOf = bySeed([0, 1, 3, 6, 7, 20], (seed) => new Land(seed, game.land));

describe("the lattice", () => {
  test("the four points round a tile are kept in four slots", () => {
    for (let j = -3; j < 400; j += 7)
      for (let i = -5; i < 400; i += 3) {
        const slots = new Set([slotOf(i, j), slotOf(i + 1, j), slotOf(i, j + 1), slotOf(i + 1, j + 1)]);
        expect(slots.size).toBe(4);
      }
  });

  test("the smooth height read at a point of the lattice is that point's own: the review's case on seed 0 and the cells round it", () => {
    const land = landOf(0);
    const fields = new Fields(0, land.waters);
    const { waters } = land;
    /** A point's smooth height as `fields.ts` defines it: the broad height, what a hollow is raised by, and the middling hills, calmed under a lake. */
    const own = (x: number, y: number): number => {
      const b = broad(x, y, 0);
      const calm = 1 - 0.85 * waters.lake(x, y, noLake()).inside;
      return b + waters.raise(x, y) + hollows(x, y, b, 0) * calm;
    };
    expect(fields.smooth(28892, 24536)).toBe(own(28892, 24536));
    for (let j = 6100; j < 6200; j++)
      for (let i = 7200; i < 7300; i++)
        expect(fields.smooth(i * LATTICE, j * LATTICE)).toBe(own(i * LATTICE, j * LATTICE));
  });
});

/** Where a bank running along a row is set aside, tile by tile: a brook's (its short wave alone) or a broad river's. */
const bank = (half: number): number[] =>
  Array.from({ length: 2000 }, (_, x) => bankAside(0, x, 4000, 0, 1, 0, half, 11));

/** The runs between the places a wave crosses from set out to set in: each's length and how far it reaches. */
function runs(wave: readonly number[]): { length: number; reach: number }[] {
  const out: { length: number; reach: number }[] = [];
  let [from, reach] = [0, 0];
  for (let x = 1; x < wave.length; x++) {
    reach = Math.max(reach, Math.abs(wave[x] ?? 0));
    if (Math.sign(wave[x] ?? 0) === Math.sign(wave[x - 1] ?? 0)) continue;
    if (from > 0) out.push({ length: x - from, reach });
    [from, reach] = [x, 0];
  }
  return out;
}

/** How spread some numbers are: their spread over their mean. */
function spread(values: readonly number[]): number {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length) / mean;
}

describe("shores and banks", () => {
  test("seed 7: none runs straight for more than 8 tiles, and none leaves a pool or an islet of under 6 tiles beside it, where lakes' squares meet the land and along rivers", () =>
    shoresHold(landOf(7)));

  test("the cases found while the waves were made: an islet at a hairpin's tip on seed 1 and on seed 6, at a river's mouth into a lake on seed 0 and on seed 20, in a lake on seed 3; a bank straight for 12 tiles on seed 3", () => {
    for (const [seed, x, y] of [
      [1, 28888, 27693],
      [6, 17528, 20651],
      [0, 11819, 44634],
      [20, 41499, 21892],
      [3, 42507, 48987],
      [3, 36180, 18805],
    ] as const) {
      const land = landOf(seed);
      expect(smallBits(land, x - 48, y - 48, 96)).toEqual([]);
      expect(longestStraight(land, x - 48, y - 48, 96)).toBeLessThanOrEqual(8);
    }
  });

  test("a river's two banks are each their own: across seed 7's rivers, the two banks are set aside by different amounts at the same place along the river", () => {
    const land = landOf(7);
    const p = land.waters.points;
    let [looked, alike] = [0, 0];
    for (let k = 0; k + 1 < p.x.length; k += Math.ceil(p.x.length / 400)) {
      if (p.on[k] !== 1) continue;
      const [x, y, half] = [p.x[k] ?? 0, p.y[k] ?? 0, p.half[k] ?? 0];
      const [dx, dy] = [(p.x[k + 1] ?? 0) - x, (p.y[k + 1] ?? 0) - y];
      const long = Math.hypot(dx, dy) || 1;
      const [nx, ny] = [-dy / long, dx / long];
      // The places on the two banks, the channel's half width either side of its middle, and how far each bank is set aside there.
      const left = bankAside(0, x + nx * half, y + ny * half, nx, ny, 0, half, 7);
      const right = bankAside(0, x - nx * half, y - ny * half, -nx, -ny, 1, half, 7);
      looked++;
      if (Math.abs(left - right) < 0.15) alike++;
    }
    expect(looked).toBeGreaterThan(300);
    expect(alike / looked).toBeLessThan(0.2);
  });

  test("no rhythm can be counted along an edge: along 2,000 tiles of a row, the short wave's bays and points are each 3 to 5 tiles long and of differing lengths and depths, and a broad river's banks have bays of differing depths tens of tiles long", () => {
    const short = runs(bank(1.2));
    expect(Math.min(...short.map((r) => r.length))).toBeGreaterThanOrEqual(3);
    expect(Math.max(...short.map((r) => r.length))).toBeLessThanOrEqual(5);
    expect(spread(short.map((r) => r.length))).toBeGreaterThan(0.1);
    expect(spread(short.map((r) => r.reach))).toBeGreaterThan(0.15);
    const wide = runs(bank(9).map((v, x, all) => (v + (all[x - 1] ?? v) + (all[x + 1] ?? v)) / 3));
    expect(Math.max(...wide.map((r) => r.reach))).toBeGreaterThan(2);
    expect(spread(wide.map((r) => r.reach))).toBeGreaterThan(0.3);
  });

  test("the review's lake edges, 255 tiles straight on seed 0 at 30721, 46976 and on seed 20 at 26625, 11135, and 52 on seed 0 at 24704, 9817", () => {
    for (const [seed, x, y] of [
      [0, 30721, 46976],
      [20, 26625, 11135],
      [0, 24704, 9817],
    ] as const) {
      const land = landOf(seed);
      for (let k = -128; k < 128; k += 96) expect(longestStraight(land, x - 48 + k, y - 48, 96)).toBeLessThanOrEqual(8);
    }
  });
});

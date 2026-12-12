import { describe, expect, test } from "bun:test";

import { LAND } from "@sequoia-leaf/factory";
import { SIZE } from "@sequoia-leaf/world";

import { countryRow, placeBushes, PLACED, squareBytes, YardBushes } from "./hedge.ts";

/** Two sites with two tiles of open grass between them, open grass round both. */
const sites = new Uint8Array(SIZE * SIZE);
const lay = (n: number, x0: number, x1: number): void => {
  for (let y = 100; y < 140; y++) for (let x = x0; x < x1; x++) sites[y * SIZE + x] = n;
};
lay(1, 100, 120);
lay(2, 122, 142);
const placed = placeBushes(
  90 * 16,
  95 * 16,
  150 * 16,
  145 * 16,
  countryRow(squareBytes(new Uint8Array(SIZE * SIZE), sites, SIZE)),
);
const tile = (v: number): number => Math.floor(v / 16);
/** Each bush's foot and its crown's middle, as tiles. */
const bushes = Array.from({ length: placed.length / PLACED }, (_, i) => {
  const [fx = 0, fy = 0, mx = 0, my = 0] = placed.subarray(i * PLACED, i * PLACED + 4);
  return { foot: [tile(fx), tile(fy)], crown: [tile(mx), tile(my)] } as const;
});

describe("hedgerows from sites.png", () => {
  test("open ground between two sites holds one, a site's side against the wild holds one, a site's own tiles none", () => {
    expect(bushes.some(({ foot: [x, y] }) => x >= 120 && x < 122 && y >= 100 && y < 140)).toBe(true);
    expect(bushes.some(({ foot: [x, y] }) => x < 100 && y >= 100 && y < 140)).toBe(true);
    expect(bushes.every(({ foot: [x, y] }) => sites[y * SIZE + x] === 0)).toBe(true);
    expect(bushes.every(({ crown: [x, y] }) => sites[y * SIZE + x] === 0)).toBe(true);
  });
});

test("the next part reads changed ownership and the current lane, even with the same clearing function", () => {
  const owned = new Set([0]);
  const cleared = (plot: number): boolean => owned.has(plot);
  const a = LAND.plots[0];
  if (!a) throw Error("No first plot");
  const count = (lane?: Uint8Array): number => {
    const row = new YardBushes(LAND, cleared, lane);
    let painted = 0;
    const edge = (a.x + a.w) * 16;
    for (let y = a.y * 16 + 32; y < (a.y + a.h) * 16 - 32; y++)
      for (let x = edge - 16; x < edge + 48; x++) if (row.over(x, y, 0) !== 0) painted++;
    return painted;
  };
  const first = count();
  expect(first).toBeGreaterThan(0);
  expect(count(new Uint8Array(LAND.plot.length).fill(1))).toBe(0);
  expect(count()).toBe(first);
  owned.add(1);
  expect(count()).toBe(0);
  owned.delete(1);
  expect(count()).toBe(first);
});

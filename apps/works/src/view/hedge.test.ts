import { describe, expect, test } from "bun:test";

import { LAND } from "@sequoia-leaf/factory";
import { SIZE } from "@sequoia-leaf/world";

import { pack } from "../art/ground.ts";
import { countryRow, nearCleared, paintHedge, placeBushes, PLACED, squareBytes } from "./hedge.ts";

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
    const box = { x: (a.x + a.w) * 16 - 16, y: a.y * 16 + 32, w: 64, h: a.h * 16 - 64 };
    const px = new Uint32Array(box.w * box.h);
    paintHedge(LAND, cleared, lane, box, px, pack);
    return px.filter((p) => p !== 0).length;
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

test("painting adjacent parts preserves the order of the crowns and shadows across their edge", () => {
  const plot = LAND.plots[0];
  if (!plot) throw Error("No first plot");
  const x = (plot.x + plot.w) * 16 - 16;
  const y = plot.y * 16;
  const w = 64;
  const paint = (offset: number, h: number) => {
    const px = new Uint32Array(w * h).fill(0xffafdebe);
    paintHedge(LAND, (n) => n === 0, undefined, { x, y: y + offset, w, h }, px, pack);
    return px;
  };
  const full = paint(0, 128);
  const cut = 53;
  expect(full.subarray((cut - 1) * w, (cut + 1) * w).some((p) => p !== 0xffafdebe)).toBe(true);
  expect(paint(0, cut)).toEqual(full.subarray(0, cut * w));
  expect(paint(cut, 128 - cut)).toEqual(full.subarray(cut * w));
});

test("cleared tiles win over a neighbouring fringe and the fringe never wraps at the land edge", () => {
  const plot = new Uint8Array(15);
  plot[4] = plot[8] = 1;
  const land = { ...LAND, w: 5, h: 3, plot };
  const near = nearCleared(land, (p) => p === 1);
  expect([...near]).toEqual([0, 0, 1, 1, 2, 0, 0, 1, 2, 1, 0, 0, 1, 1, 1]);
  expect(nearCleared(land, () => false)).toEqual(new Uint8Array(15));
  expect(nearCleared(land, () => true)).toEqual(new Uint8Array(15).fill(2));
});

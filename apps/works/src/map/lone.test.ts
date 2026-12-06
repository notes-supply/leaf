/**
 * The far rungs' ground at their own pixels is never a speckle (`map/looks.ts`): a thing is drawn at a
 * rung only where it has two pixels of its own or more, and what would be smaller goes into its tile's
 * colour, in patches several tiles across. So over real land (the test country, by the land's own
 * making), at every rung from the driving rung out, almost no pixel differs sharply from all four of
 * its neighbours. The bound is set from the half, which looked right (0.00 to 0.02 per cent), and the
 * far maps (to 0.16): the old 1 px rung's flowers, stones and tufts a pixel a tile (11 to 12 per cent)
 * and the old driving rung's lone blades (1.7 to 3.5) were over it.
 */
import { describe, expect, test } from "bun:test";

import { testCountry } from "../../test/country.ts";
import { type BlockLand, blockPixels, blockTiles } from "./blockpaint.ts";
import { LineIndex, linesOf, onSquare, squareBox } from "./lines.ts";
import { SKETCH_BLOCK, sketchPixels } from "./sketch.ts";
import { standsIn } from "./stands.ts";

/** A small step in colour: the three channels' differences summed, about 16 a channel. */
const STEP = 48;
/** The most of a rung's pixels that may stand out alone: half a per cent. */
const BOUND = 0.005;

const { land, layout } = testCountry();
const lines = new LineIndex(() => linesOf(layout.roads, []));
const block: BlockLand = {
  land,
  square: onSquare(layout.towns.map(squareBox)),
  stands: (x, y, w, h) => standsIn(land, layout, x, y, w, h),
  ways: (box) => lines.near(box),
};

const far = (a: number, b: number): number =>
  Math.abs((a & 255) - (b & 255)) +
  Math.abs(((a >>> 8) & 255) - ((b >>> 8) & 255)) +
  Math.abs(((a >>> 16) & 255) - ((b >>> 16) & 255));

/** The share of a picture's pixels (`w` a row, its rim left out) that differ from all four neighbours by more than a step. */
function lone(px: Uint32Array, w: number): number {
  const h = px.length / w;
  let n = 0;
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const at = y * w + x;
      const c = px[at] ?? 0;
      const round = [px[at - 1], px[at + 1], px[at - w], px[at + w]];
      if (round.every((d) => far(c, d ?? 0) > STEP)) n++;
    }
  return n / ((w - 2) * (h - 2));
}

/** Blocks `n` by `n` laid together, `size` pixels a side each, made by `make` from their place in the grid. */
function laid(n: number, size: number, make: (i: number, j: number) => Uint32Array): Uint32Array {
  const w = n * size;
  const out = new Uint32Array(w * w);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const px = make(i, j);
      for (let y = 0; y < size; y++) out.set(px.subarray(y * size, (y + 1) * size), (j * size + y) * w + i * size);
    }
  return out;
}

/** About 256 by 256 pixels of a rung round a tile: the land's cells from a pixel a tile in, a sketch further out. */
function picture(s: number, x: number, y: number): { px: Uint32Array; w: number } {
  if (s >= 1) {
    const tiles = blockTiles(s);
    const [n, size] = [Math.max(2, Math.ceil(256 / (tiles * s))), tiles * s];
    const [bx, by] = [Math.floor(x / tiles) - n / 2, Math.floor(y / tiles) - n / 2].map(Math.floor);
    const make = (i: number, j: number): Uint32Array =>
      blockPixels(block, ((bx ?? 0) + i) * tiles, ((by ?? 0) + j) * tiles, s);
    return { px: laid(n, size, make), w: n * size };
  }
  const span = SKETCH_BLOCK / s;
  const [bx, by] = [Math.floor(x / span) - 1, Math.floor(y / span) - 1];
  const make = (i: number, j: number): Uint32Array =>
    sketchPixels(land, layout, (bx + i) * span, (by + j) * span, 1 / s);
  return { px: laid(2, SKETCH_BLOCK, make), w: 2 * SKETCH_BLOCK };
}

describe("the far rungs' ground", () => {
  test("over the capital and the town furthest from it, at every rung from the driving rung out, has few pixels that stand out alone", () => {
    const [capital] = layout.towns;
    if (capital === undefined) throw new Error("No capital");
    const furthest = layout.towns.toSorted(
      (a, b) => Math.hypot(b.x - capital.x, b.y - capital.y) - Math.hypot(a.x - capital.x, a.y - capital.y),
    )[0];
    const over: string[] = [];
    for (const [name, at] of [
      ["capital", capital],
      ["far town", furthest ?? capital],
    ] as const)
      for (const s of [6, 5, 4, 2, 1, 1 / 2, 1 / 4, 1 / 8, 1 / 16, 1 / 32, 1 / 64]) {
        const { px, w } = picture(s, at.x, at.y);
        const share = lone(px, w);
        if (share > BOUND) over.push(`${name} at ${s} px a tile: ${(share * 100).toFixed(2)}%`);
      }
    expect(over).toEqual([]);
  }, 120_000);
});

/**
 * The land kept round the capital (`map/kept.ts`, the land's `kept.ts`): a block a pixel a tile drawn
 * from a kept piece is pixel for pixel the block drawn from the land itself, with nothing of the land
 * worked out where the piece answers, and nothing of what stands asked for; at 2 pixels a tile it is
 * the same too.
 */
import { describe, expect, test } from "bun:test";

import { KEPT_PIECE, KEPT_SIDE, keptIn, keptOf, keptPiece, readKeptPiece, workKeptPiece } from "@sequoia-leaf/land";

import { testCountry } from "../../test/country.ts";
import { type BlockLand, blockPixels, blockTiles, type MapLand } from "./blockpaint.ts";
import { KeptLand } from "./kept.ts";
import { LineIndex, linesOf, onSquare, squareBox } from "./lines.ts";
import { standsIn } from "./stands.ts";
import { LandTiles, Needed } from "./tiles.ts";

const { land, layout } = testCountry();
const capital = layout.towns[0] ?? { x: 0, y: 0 };
const lines = new LineIndex(() => linesOf(layout.roads, []));
const block: BlockLand = {
  land,
  square: onSquare(layout.towns.map(squareBox)),
  stands: (x, y, w, h) => standsIn(land, layout, x, y, w, h),
  ways: (box) => lines.near(box),
};

/** The capital's own piece, in the middle of the kept square. */
const MIDDLE = (KEPT_SIDE / 2) * KEPT_SIDE + KEPT_SIDE / 2;

describe("a kept piece", () => {
  test("is named, placed and read as it was made", () => {
    const { x0, y0 } = keptPiece(capital, MIDDLE);
    expect([x0 <= capital.x, capital.x < x0 + KEPT_PIECE, y0 <= capital.y, capital.y < y0 + KEPT_PIECE]).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect([keptOf(`land-${MIDDLE}`), keptOf("land-256"), keptOf("land-1-2"), keptOf("stretch-1-2")]).toEqual([
      MIDDLE,
      null,
      null,
      null,
    ]);
    expect(keptIn(capital, { x0: x0 + 1, y0: y0 + 1, x1: x0 + KEPT_PIECE, y1: y0 + 2 })).toEqual([MIDDLE, MIDDLE + 1]);
    const piece = readKeptPiece(workKeptPiece(land, x0, y0));
    expect([piece?.x0, piece?.y0, piece?.ground[0], piece?.ground.length]).toEqual([
      x0,
      y0,
      land.at(x0, y0),
      KEPT_PIECE * KEPT_PIECE,
    ]);
    expect(readKeptPiece(new Uint8Array(10))).toBeNull();
  });

  test("draws a pixel a tile, and 2 pixels a tile, as the land does, reading nothing of the land where it answers", () => {
    const { x0, y0 } = keptPiece(capital, MIDDLE);
    const bytes = workKeptPiece(land, x0, y0);
    const inside = (x: number, y: number): boolean => x >= x0 && y >= y0 && x < x0 + KEPT_PIECE && y < y0 + KEPT_PIECE;
    const read: string[] = [];
    // The land, but every question about a tile of the piece written down.
    const watched: MapLand = {
      at: (x, y) => (inside(x, y) && read.push(`at ${x},${y}`), land.at(x, y)),
      chunk: (cx, cy) => (inside(cx * 32, cy * 32) && read.push(`chunk ${cx},${cy}`), land.chunk(cx, cy)),
      more: (cx, cy) => (inside(cx * 32, cy * 32) && read.push(`more ${cx},${cy}`), land.more(cx, cy)),
    };
    const kept = new KeptLand(watched);
    expect(kept.add(bytes)).toBe(true);
    const stood: string[] = [];
    const keptBlock: BlockLand = {
      ...block,
      land: kept,
      stands: (x, y, w, h) => (stood.push(`${x},${y}`), standsIn(land, layout, x, y, w, h)),
    };
    // The blocks of the piece's middle, round the capital's square, their rims and crossings' reach within the piece.
    const tiles = blockTiles(1);
    const corners: [number, number][] = [];
    for (let by = y0 + tiles; by < y0 + KEPT_PIECE - tiles; by += tiles)
      for (let bx = x0 + tiles; bx < x0 + KEPT_PIECE - tiles; bx += tiles) corners.push([bx, by]);
    const differ = corners.filter(([bx, by]) => {
      const [a, b] = [blockPixels(keptBlock, bx, by, 1), blockPixels(block, bx, by, 1)];
      return a.some((v, k) => v !== b[k]);
    });
    expect(differ).toEqual([]);
    expect([read.length, stood.length]).toEqual([0, 0]);
    // At 2 pixels a tile what stands is read (the woods' crowns), from the land itself: the same pixels.
    const [bx, by] = corners[0] ?? [x0, y0];
    expect(blockPixels(keptBlock, bx, by, 2)).toEqual(blockPixels(block, bx, by, 2));
  }, 60_000);
});

describe("a block over a kept piece still coming", () => {
  test("waits for it rather than work the land out, and is the land's once it will not come", () => {
    const { x0, y0 } = keptPiece(capital, MIDDLE);
    const kept = new KeptLand(land);
    kept.coming(x0, y0, true);
    const asked: string[] = [];
    const makers = {
      free: true,
      cells: (bx: number, by: number) => {
        asked.push(`${bx},${by}`);
        return new Promise<CanvasImageSource | null>(() => undefined);
      },
      sketch: () => new Promise<CanvasImageSource | null>(() => undefined),
    };
    const tiles = new LandTiles(kept, [], undefined, undefined, null, () => makers);
    // A box in the middle of the piece, and one well off it.
    const on = { x0: x0 + 200, y0: y0 + 200, x1: x0 + 300, y1: y0 + 300 };
    const off = { x0: x0 - 4000, y0: y0 - 4000, x1: x0 - 3900, y1: y0 - 3900 };
    tiles.work(new Needed(on, [{ s: 1, box: on }]), 1000, () => performance.now());
    tiles.work(new Needed(off, [{ s: 1, box: off }]), 1000, () => performance.now());
    expect(asked.every((a) => Number(a.split(",")[0]) < x0)).toBe(true);
    expect(asked.length).toBeGreaterThan(0);
    asked.length = 0;
    kept.coming(x0, y0, false);
    tiles.work(new Needed(on, [{ s: 1, box: on }]), 1000, () => performance.now());
    expect(asked.length).toBeGreaterThan(0);
  });
});

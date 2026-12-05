import { describe, expect, test } from "bun:test";
/**
 * A parcel's outline as the runs of its rows (`outline.ts`): what it says of a tile, a row and a
 * box is what a byte a tile of its box says; it is written as bytes and read back as it was; and it
 * holds a small share of what a byte a tile held, which is the line here.
 */

import { keptRegion, keptTown } from "../src/cache.ts";
import { Outline, outlineOf, readTown, shapeHash, STARTER, townBytes } from "../src/index.ts";

const game = STARTER;
const region = keptRegion(game, 7, undefined, false);
const metro = keptTown(game, region, 0);

/** A box of bytes from rows of text: `#` a tile kept. */
const boxOf = (rows: readonly string[]): Uint8Array =>
  Uint8Array.from(rows.join("").split(""), (c) => (c === "#" ? 1 : 0));

/** A shape with a row of none, runs that end a row and begin the next, a hole, and a row of one run. */
const SHAPE = ["..##..##", "........", "#......#", "##.##.##", "########", "...#...."];
const [W, H] = [8, SHAPE.length];

/** The hash of a box and outline as it was worked out when an outline was a byte a tile. */
function hashOfBytes(x: number, y: number, w: number, h: number, outline: Uint8Array): number {
  let h32 = 2166136261;
  for (const v of [x, y, w, h]) h32 = Math.imul(h32 ^ (v & 0xffff), 16777619) ^ Math.imul(h32 ^ (v >>> 16), 16777619);
  for (const b of outline) h32 = Math.imul(h32 ^ b, 16777619);
  return h32 >>> 0;
}

describe("an outline", () => {
  test("says of every tile, every run and every box what a byte a tile of its box says", () => {
    const bytes = boxOf(SHAPE);
    const outline = outlineOf(bytes, W, 0, 0, W, H);
    expect([outline.w, outline.h, outline.tiles, outline.runs]).toEqual([W, H, 21, 9]);
    expect([...outline.box()]).toEqual([...bytes]);
    for (let y = -1; y <= H; y++)
      for (let x = -1; x <= W; x++)
        expect(outline.has(x, y)).toBe(x >= 0 && y >= 0 && x < W && y < H && bytes[y * W + x] === 1);
    const seen: number[][] = [];
    outline.walk((ly, x0, x1) => seen.push([ly, x0, x1]));
    expect(seen.slice(0, 4)).toEqual([
      [0, 2, 4],
      [0, 6, 8],
      [2, 0, 1],
      [2, 7, 8],
    ]);
    // Within a box of its tiles, each run cut to it; a box that lies partly outside gives what lies inside.
    const within: number[][] = [];
    outline.walk((ly, x0, x1) => within.push([ly, x0, x1]), { x0: 1, y0: 3, x1: 20, y1: 5 });
    expect(within).toEqual([
      [3, 1, 2],
      [3, 3, 5],
      [3, 6, 8],
      [4, 1, 8],
    ]);
  });

  test("is cut from a box of bytes in a box of its own, and painted into one of whoever asks", () => {
    const bytes = boxOf(SHAPE);
    // A box that begins inside the shape and ends beyond it: what lies outside the bytes is nobody's.
    const part = outlineOf(bytes, W, 2, 3, 12, 6);
    expect([part.w, part.h, part.tiles]).toEqual([12, 6, 4 + 6 + 1]);
    expect(part.has(0, 0)).toBe(false);
    expect(part.has(1, 0)).toBe(true);
    expect(part.has(1, 2)).toBe(true);
    const painted = outlineOf(bytes, W, 0, 0, W, H).paint(new Uint8Array(5 * 4), 5, -2, -3);
    expect([...painted]).toEqual([...boxOf([".##.#", "#####", ".#...", "....."])]);
  });

  test("of no tiles, of one row, and one too large for numbers of 16 bits, are outlines like any other", () => {
    const none = new Outline(16, 16);
    expect([none.tiles, none.runs, none.has(3, 3), [...none.box()].some((b) => b === 1)]).toEqual([0, 0, false, false]);
    expect(new Outline(0, 0).box().length).toBe(0);
    // 40,000 rows of two runs: more numbers than 16 bits count, and a box wider than 16 bits reach.
    const runs: number[] = [];
    for (let ly = 0; ly < 40_000; ly++) runs.push(ly, 1, 3, ly, 70_000, 70_001);
    const large = new Outline(70_002, 40_000, runs);
    expect([large.tiles, large.runs, large.bytes]).toEqual([120_000, 80_000, (40_001 + 160_000) * 4]);
    expect([large.has(2, 39_999), large.has(70_000, 0), large.has(69_999, 0), large.has(3, 5)]).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(() => new Outline(8, 8, [1, 0, 2, 0, 0, 2])).toThrow();
    expect(() => new Outline(8, 8, [0, 0, 4, 0, 3, 6])).toThrow();
    expect(() => new Outline(8, 8, [0, 6, 9])).toThrow();
    expect(() => new Outline(8, 8, [8, 0, 1])).toThrow();
  });

  test("hashes as a byte a tile of its box did, so that every claim a world keeps still knows its parcel", () => {
    const bytes = boxOf(SHAPE);
    expect(shapeHash(48, 1024, W, H, outlineOf(bytes, W, 0, 0, W, H))).toBe(hashOfBytes(48, 1024, W, H, bytes));
    for (const { parcel: p, outline } of metro.cuts.slice(0, 40))
      expect(p.hash).toBe(hashOfBytes(p.x, p.y, p.w, p.h, outline.box()));
  });

  test("is written as bytes and read back as it was: the metropolis's, and one whose runs end a row and begin the next", () => {
    const parcel = metro.cuts[0]?.parcel;
    if (parcel === undefined) throw new Error("no parcel");
    const odd = [SHAPE, ["########", "########"], ["#......#", "#......#"], ["........"], ["#"]].map((rows) => {
      const [w, h] = [rows[0]?.length ?? 0, rows.length];
      return { parcel: { ...parcel, w, h }, outline: outlineOf(boxOf(rows), w, 0, 0, w, h) };
    });
    const back = readTown(townBytes({ town: 0, lanes: [], cuts: [...odd, ...metro.cuts] }));
    expect(back.cuts.length).toBe(odd.length + metro.cuts.length);
    for (const [k, cut] of [...odd, ...metro.cuts].entries()) {
      const read = back.cuts[k]?.outline;
      expect([read?.w, read?.h, read?.runs, read?.tiles]).toEqual([
        cut.outline.w,
        cut.outline.h,
        cut.outline.runs,
        cut.outline.tiles,
      ]);
      expect(Bun.hash.crc32(read?.box() ?? new Uint8Array(1))).toBe(Bun.hash.crc32(cut.outline.box()));
    }
  });

  test("holds a small share of what a byte a tile held: the metropolis's parcels' outlines under 0.6 MB, where their boxes are 13.8 MB", () => {
    let [boxes, held, tiles] = [0, 0, 0];
    for (const { parcel, outline } of metro.cuts) {
      boxes += parcel.w * parcel.h;
      held += outline.bytes;
      tiles += outline.tiles;
      expect(outline.tiles).toBe(parcel.area);
    }
    expect(metro.cuts.length).toBeGreaterThan(400);
    expect(boxes).toBeGreaterThan(13_000_000);
    expect(tiles).toBeGreaterThan(boxes / 3);
    // Measured: 452,718 bytes for 13,795,840 tiles of boxes, about a thirtieth.
    expect(held).toBeLessThan(600_000);
    expect(held * 20).toBeLessThan(boxes);
  });
});

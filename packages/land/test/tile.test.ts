import { describe, expect, test } from "bun:test";
/**
 * One tile, one answer: a tile read alone (`Land.read`, `Land.natural`) is exactly the tile its chunk
 * holds, its ground and all four bytes of its more, on seed 0, read through the path the world and
 * the page use (`openRegion`, then `Land.chunk` and `Land.more`), in chunks along rivers, on lake
 * shores and across the edges of the waters' squares; and the cases the review found. The same test
 * on four more seeds is held at the landing (`seeds.landing.ts`).
 */

import { Land, LAND_CHUNK, STARTER } from "../src/index.ts";
import { quick } from "./regions.ts";
import { differences, tilesHold } from "./seeded.ts";

const game = STARTER;

describe("one tile, one answer", () => {
  test("seed 0: a tile read alone is its chunk's, ground and more, along rivers, on lake shores and across squares' edges", () =>
    tilesHold(quick(game, 0)));

  test("the review's cases: a tile on seed 0 that was wood alone and a rock face in its chunk, and one marsh alone and stone in its chunk", () => {
    const land = new Land(0, game.land);
    for (const [x, y] of [
      [37120, 11121],
      [40798, 13947],
      [36163, 11808],
      [36663, 11108],
    ] as const) {
      expect(land.natural(x, y)).toBe(land.chunk(x >> 5, y >> 5)[(y & 31) * LAND_CHUNK + (x & 31)] ?? -1);
      expect(differences(land, [[x >> 5, y >> 5]])).toEqual([]);
    }
  });

  test("a place as a map draws it (`Land.sketch`) is the same whatever tile was worked out before it: seed 7's rock face at 17031, 43034 leaves no rock face on the places sketched after it", () => {
    const land = new Land(7, game.land);
    const out = { h: 0 };
    // Places of dry land, and one at sea: a line of them across the region's middle and one down it.
    const places: [number, number][] = [];
    for (let k = 12_000; k <= 52_000; k += 2000) places.push([k, 33_968], [32_768, k]);
    const sketched = (): number[] => places.map(([x, y]) => land.sketch(x, y, out));
    const fresh = sketched();
    expect(new Set(fresh).size).toBeGreaterThan(2);
    expect(fresh).not.toContain(land.parts.face);
    // A rock face worked out alone, then a chunk that ends on one, then open ground: each leaves the sketch as it was.
    expect(land.natural(17_031, 43_034)).toBe(land.parts.face);
    expect(sketched()).toEqual(fresh);
    land.chunk(17_031 >> 5, 43_034 >> 5);
    expect(sketched()).toEqual(fresh);
    land.natural(32_768, 33_968);
    expect(sketched()).toEqual(fresh);
  });
});

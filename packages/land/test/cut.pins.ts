import { describe, expect, test } from "bun:test";
/**
 * The country's parcels cut cheaply (`wide.ts`, `held.ts`): what is read of the land for a cut is
 * what the land's own grounds say, however a chunk was told; a cell is cut the same, tile for tile,
 * as when every tile of its box is asked everything; open sea is told without reading it, and is
 * the sea wherever it is told; and the bounds and readings those stand on hold.
 *
 * Whole stretches were held to the bytes the cut gave before it was made cheap when it was: all 256
 * of seed 7 and thirty each of seeds 3 and 12. No test can do that again without that code, so the
 * straight cut is kept for the tests (`straight.ts`), and a frontier cell is held to it at the
 * landing (`seeds.landing.ts`): its box is some thousands of chunks, each read whole.
 */

import { keptRegion } from "../src/cache.ts";
import { LOW, LOW_COUNT, lowAt, lowOf } from "../src/cover.ts";
import { surelySea } from "../src/dry.ts";
import { Fields } from "../src/fields.ts";
import { Held, Land, LAND_CHUNK, mayHold, REGION, STARTER, vnoise, vnoiseMost } from "../src/index.ts";
import { hash } from "../src/noise.ts";
import { broad, outAtSea, SEA_UNDER } from "../src/relief.ts";
import { cutWide, wideCells } from "../src/wide.ts";
import { straight, told } from "./straight.ts";

const SEED = 7;
const game = STARTER;
/** The test region with nothing but its plan's base laid on it: as the plan's work has it. */
const region = keptRegion(game, SEED, undefined, false);
const { land } = region;
const { towns } = region.layout;

describe("the country's parcels, cut cheaply", () => {
  test("what is read of the land for a cut is what the land's own grounds say: a parcel may hold a tile exactly where `mayHold` says so of its chunk's ground, along a line across the region and one down it, every way a chunk is told", () => {
    const held = new Held(land);
    const row = Math.floor(region.layout.town.y / LAND_CHUNK);
    const column = Math.floor(region.layout.town.x / LAND_CHUNK) + 40;
    const chunks: [number, number][] = [];
    for (let k = 0; k < REGION / LAND_CHUNK; k += 9) chunks.push([k, row], [column, k]);
    let differ = 0;
    for (const [cx, cy] of chunks) {
      const grounds = land.chunk(cx, cy);
      for (let i = 0; i < grounds.length; i++) {
        const [x, y] = [cx * LAND_CHUNK + (i % LAND_CHUNK), cy * LAND_CHUNK + Math.floor(i / LAND_CHUNK)];
        if (held.at(x, y) !== mayHold(land.parts, grounds[i])) differ++;
      }
    }
    expect(differ).toBe(0);
    // Open sea told by the coast's line, dry land by its bounds, rock faces alone, tile by tile, and whole chunks under a road.
    for (const count of Object.values(held.read)) expect(count).toBeGreaterThan(0);
  });

  test("a cell is cut the same, tile for tile, as when every tile of its box is asked everything: second-base cells by the metropolis, one that gives a parcel and one that gives none", () => {
    const { x, y } = region.layout.town;
    const cells = wideCells("second", towns, SEED, x - 2400, y - 2400, x + 2400, y + 2400);
    const held = new Held(land);
    const cuts = cells.slice(0, 40).map((cell) => ({ cell, cut: cutWide(land, cell, "second", towns, held) }));
    const [gives, none] = [cuts.find((c) => c.cut !== null), cuts.find((c) => c.cut === null)];
    if (gives === undefined || none === undefined) throw new Error("no such cells by the metropolis");
    for (const { cell, cut } of [gives, none]) expect(told(cut)).toBe(told(straight(land, cell, "second", towns)));
    // And the same with a reading of its own as with one that has read forty cells.
    expect(told(cutWide(land, gives.cell, "second", towns))).toBe(told(gives.cut));
  });

  test("open sea gives no parcel and is not read to say so: every cell of the region's corner stretch, with no chunk of it told any way", () => {
    const held = new Held(land);
    const cells = wideCells("frontier", towns, SEED, 0, 0, 4096, 4096);
    expect(cells.length).toBeGreaterThan(8);
    for (const cell of cells) expect(cutWide(land, cell, "frontier", towns, held)).toBeNull();
    expect(held.read).toEqual({ sea: 0, dry: 0, faces: 0, tiles: 0, whole: 0 });
  });

  test("where the sea is told surely it is the sea: the broad height is under it everywhere `outAtSea` says, and every tile of a chunk `surelySea` names is water, on seeds 7, 3 and 20", () => {
    let [boxes, named] = [0, 0];
    for (const seed of [SEED, 3, 20]) {
      const sea = seed === SEED ? land : new Land(seed, game.land);
      for (let k = 0; k < 4000; k++) {
        const [x, y] = [Math.floor(hash(k, 1, seed) * REGION), Math.floor(hash(k, 2, seed) * REGION)];
        const side = 16 + Math.floor(hash(k, 3, seed) * 600);
        if (!outAtSea(x, y, x + side, y + side, seed)) continue;
        boxes++;
        for (const [u, v] of [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
          [0.37, 0.61],
        ] as const)
          expect(broad(x + u * side, y + v * side, seed)).toBeLessThan(-SEA_UNDER);
        const [cx, cy] = [Math.floor(x / LAND_CHUNK), Math.floor(y / LAND_CHUNK)];
        if (
          named >= 60 ||
          !surelySea(sea, cx * LAND_CHUNK, cy * LAND_CHUNK, cx * LAND_CHUNK + 31, cy * LAND_CHUNK + 31)
        )
          continue;
        named++;
        expect(sea.chunk(cx, cy).every((ground) => ground === sea.parts.water)).toBe(true);
      }
    }
    expect(boxes).toBeGreaterThan(1000);
    expect(named).toBe(60);
  });

  test("the bounds and readings a cut stands on: a noise is never over its most in a box; one slow field read alone is the one read with the twelve; and a field read over a box is the field tile by tile", () => {
    for (let k = 0; k < 2000; k++) {
      const [x, y] = [hash(k, 4, SEED) * 50 - 25, hash(k, 5, SEED) * 50 - 25];
      const [w, h] = [hash(k, 6, SEED) * 2.5, hash(k, 7, SEED) * 2.5];
      const most = vnoiseMost(x, y, x + w, y + h, k);
      for (let n = 0; n < 12; n++)
        expect(vnoise(x + w * hash(k, n, 8), y + h * hash(k, n, 9), k)).toBeLessThanOrEqual(most);
    }
    const all = new Float64Array(LOW_COUNT);
    for (let k = 0; k < 200; k++) {
      const [x, y] = [Math.floor(hash(k, 10, SEED) * REGION), Math.floor(hash(k, 11, SEED) * REGION)];
      lowAt(x, y, SEED, all, 0);
      expect(Array.from(all, (_, field) => lowOf(x, y, SEED, field))).toEqual([...all]);
    }
    const fields = new Fields(SEED, land.waters);
    const over = new Float64Array(34 * 34);
    for (const [x0, y0] of [
      [20_001, 30_003],
      [32_764, 33_968],
      [41_000, 22_222],
    ] as const)
      for (const field of [0, LOW.faceMin + 1, LOW.lean + 1]) {
        fields.over(x0, y0, 34, 34, field, over);
        const tiles = Array.from(over, (_, i) => {
          const [x, y] = [x0 + (i % 34), y0 + Math.floor(i / 34)];
          return field === 0 ? fields.smooth(x, y) : fields.low(x, y, field - 1);
        });
        expect([...over]).toEqual(tiles);
      }
  });
});

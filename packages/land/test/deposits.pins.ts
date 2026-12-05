import { describe, expect, test } from "bun:test";
/**
 * The deposits every home parcel is given (`deposits.ts`): one small bank or outcrop of each ground
 * the content says a home parcel holds at least, but wood, on each home cell of the test region,
 * where the ground's own rise and fall puts it, the size it should be and with room for its blocks;
 * the same whatever is read first; and the land's own ground on every tile of it.
 */

import { keptRegion } from "../src/cache.ts";
import { homeCut } from "../src/cells.ts";
import { blocksIn, type Deposit, Deposits, REACH } from "../src/deposits.ts";
import { groundNumber, homeCells, STARTER } from "../src/index.ts";
import { detail } from "../src/relief.ts";

const game = STARTER;
/** The test region, its plan's base read from disk (`tools/bake.ts` keeps it): placing its towns anew would cost more than a test. */
const region = keptRegion(game, 7, undefined, false);
const { land } = region;
const towns = region.layout.towns;
const data = game.land;
const id = groundNumber;

/** Fresh deposits of the test region, open ground as its map has it. */
function fresh(): Deposits {
  const d = new Deposits(land, data);
  d.setTowns(towns, region.layout.roads);
  return d;
}

/** The squares of the home grid whose cells are a town's home cells. */
const squaresOf = (t: (typeof towns)[number]): (readonly [number, number])[] =>
  homeCells(t, land.seed).map((c) => [c.i, c.j] as const);

/** Every tile of a deposit. */
function tilesOf(d: Deposit): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let k = 0; k < d.tiles.length; k++)
    if (d.tiles[k] === 1) out.push({ x: d.x0 + (k % d.w), y: d.y0 + Math.floor(k / d.w) });
  return out;
}

/** How a deposit lies, on average over its tiles, by the ground's own small rise and fall. */
function lie(d: Deposit): number {
  const tiles = tilesOf(d);
  return tiles.reduce((sum, t) => sum + detail(t.x, t.y, 0, land.seed), 0) / tiles.length;
}

const metro = towns[0];
if (metro === undefined) throw new Error("The test region has no town.");
/** Every seventh home cell of the metropolis. */
const some = squaresOf(metro).filter((_, k) => k % 7 === 0);

describe("deposits", () => {
  test("each home cell has at most one of each ground the content asks of a home parcel but wood, near its cut point, the size it should be, with room for its blocks, and 16 tiles from the other", () => {
    const deposits = fresh();
    const wanted = data.least.filter((l) => data.resources.some((r) => r.ground === l.ground));
    expect(wanted.map((l) => l.ground)).toEqual([id("clay"), id("stone")]);
    let both = 0;
    for (const [i, j] of some) {
      const at = homeCut(i, j, land.seed);
      const mine = deposits.of(i, j);
      expect(new Set(mine.map((d) => d.ground)).size).toBe(mine.length);
      if (mine.length === wanted.length) both++;
      for (const d of mine) {
        const least = wanted.find((l) => l.ground === d.ground);
        if (least === undefined) throw new Error(`a deposit of ground ${d.ground}, which no home parcel is asked for`);
        const tiles = tilesOf(d);
        expect(tiles.length).toBeGreaterThanOrEqual(Math.round(2.5 * least.least * 0.7));
        expect(tiles.length).toBeLessThanOrEqual(Math.round(2.5 * least.least * 1.3) + 12);
        expect(blocksIn(d)).toBeGreaterThanOrEqual(least.blocks);
        for (const t of tiles) expect(Math.hypot(t.x - at.x, t.y - at.y)).toBeLessThanOrEqual(REACH);
      }
      const [a, b] = mine;
      if (a !== undefined && b !== undefined)
        for (const p of tilesOf(a))
          for (const q of tilesOf(b)) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThanOrEqual(16);
    }
    // Cells in woods, by water or on a rock face have no room for one, and are no home parcels.
    expect(both).toBeGreaterThan(some.length * 0.5);
  });

  test("clay lies lower than stone by the ground's own small rise and fall, on every cell that has both", () => {
    const deposits = fresh();
    let both = 0;
    for (const [i, j] of some) {
      const mine = deposits.of(i, j);
      const [clay, stone] = [mine.find((d) => d.ground === id("clay")), mine.find((d) => d.ground === id("stone"))];
      if (clay === undefined || stone === undefined) continue;
      both++;
      expect(lie(clay)).toBeLessThan(lie(stone));
      // Never clay on the top third of what the ground does, nor stone on the bottom third.
      expect(lie(clay)).toBeLessThan(0.002);
      expect(lie(stone)).toBeGreaterThan(-0.002);
    }
    expect(both).toBeGreaterThan(0);
  });

  test("are the same whatever is read first, and are the land's own ground on every tile, in its chunks and read alone", () => {
    const [forward, backward] = [fresh(), fresh()];
    const ahead = some.map(([i, j]) => forward.of(i, j));
    const behind = some
      .toReversed()
      .map(([i, j]) => backward.of(i, j))
      .toReversed();
    expect(behind).toEqual(ahead);
    const tile = { ground: 0, more: new Uint8Array(4) };
    for (const d of ahead.slice(0, 40).flat())
      for (const t of tilesOf(d)) {
        expect(land.at(t.x, t.y)).toBe(d.ground);
        land.read(t.x, t.y, tile);
        expect(tile.ground).toBe(d.ground);
      }
  });
});

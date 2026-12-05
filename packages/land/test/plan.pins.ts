import { describe, expect, test } from "bun:test";
/**
 * The region's plan (`plan.ts`): its towns, roads, lanes and parcels, held on the test region (seed
 * 7: its base, the metropolis's part and the first smaller town's). The parts
 * are kept on disk (`cache.ts`), so a run after the first works none of them out again. The towns
 * and roads tile by tile, of the test region and of four more seeds, and the test region's lanes and
 * home parcels tile by tile, are held at a landing (`seeds.landing.ts`, `bun run
 * landing`): any change to the test region's is caught here by the pin.
 */

import { keptRegion, keptTown } from "../src/cache.ts";
import { cellOf, HOME_STEP } from "../src/cells.ts";
import {
  baseBytes,
  type Cut,
  LAND_CHUNK,
  type Lane,
  LAYOUT_VERSION,
  mayClaimHome,
  openRegion,
  Outline,
  parcelId,
  readBase,
  readTown,
  readWaters,
  settled,
  SMALL_TOWN,
  STARTER,
  STRETCH,
  STRETCHES_MOST,
  THINGS,
  TOWN,
  townBytes,
  watersBytes,
} from "../src/index.ts";
import { cutWide, WIDE, wideCells } from "../src/wide.ts";
import { laneCounts, overlaps, parcelFaults, treeFaults } from "./planchecks.ts";

const game = STARTER;
const region = keptRegion(game, 7);
const { land, layout } = region;
const needs = game.needs;
const metro = keptTown(game, region, 0);
/** The first smaller town's part. */
const small = keptTown(game, region, 1);

/**
 * The hash of the test region's plan under each `LAYOUT_VERSION`, a line for each: the towns' looks
 * and their things' feet, the towns, the roads, and the metropolis's and the first smaller town's
 * parcels with their outlines. When the test fails, the plan has changed: give LAYOUT_VERSION the
 * next number and add the new hash here beside it. A line is never edited once it has shipped.
 */
const LAYOUTS: Readonly<Record<number, number>> = {
  1: 1776216860,
  2: 4059710760,
  3: 2445561993,
  4: 1468398465,
  5: 462552549,
  6: 1580148357,
  7: 1929528339,
};

/** A lane of no length to speak of, by its number and the lane it leads to (-1 for the square), for the tests of the checks. */
const stretch = (id: number, toLane: number): Lane => ({ id, points: [], length: 1, toLane, toRoad: -1, at: 0 });

/** A parcel like the metropolis's first, with its gate on a lane and no further way, for the tests of the checks. */
function gated(first: number): Cut {
  const parcel = metro.cuts[0]?.parcel;
  if (parcel === undefined) throw new Error("no parcel");
  return { parcel: { ...parcel, way: [{ on: "lane", id: first, length: 1 }] }, outline: new Outline(0, 0) };
}

describe("the plan", () => {
  test("is pinned to LAYOUT_VERSION by the hash of the test region's: towns, roads, lanes, parcels and outlines", () => {
    const feet = Object.entries(THINGS).map(([is, thing]) => [is, thing.foot]);
    // An outline is hashed as a byte a tile of its box, as it was when the pin's lines were written.
    const parcels = [metro, small].flatMap((part) => part.cuts.map((c) => [c.parcel, Bun.hash.crc32(c.outline.box())]));
    const text = JSON.stringify([
      TOWN,
      SMALL_TOWN,
      feet,
      layout.towns,
      layout.roads,
      metro.lanes,
      small.lanes,
      parcels,
    ]);
    const laid = Bun.hash.crc32(text);
    expect({ version: LAYOUT_VERSION, laid }).toEqual({ version: LAYOUT_VERSION, laid: LAYOUTS[LAYOUT_VERSION] ?? -1 });
    const numbers = Object.keys(LAYOUTS).map(Number);
    expect(Math.max(...numbers)).toBe(LAYOUT_VERSION);
    expect(new Set(Object.values(LAYOUTS)).size).toBe(numbers.length);
  });

  test("a town's lanes are a tree: every lane leads to a road or the square, every end of one has a gate on it, and there are no more than 1.3 stretches for each parcel", () => {
    for (const part of [metro, small]) {
      expect(treeFaults(part)).toEqual([]);
      const counts = laneCounts(region, part);
      expect(counts.stretches).toBeLessThanOrEqual(STRETCHES_MOST * counts.parcels);
      // Most stretches have a gate on them, and no gate's way is much further than the cheapest way along cell edges.
      expect(counts.medianGates).toBeGreaterThanOrEqual(1);
      expect(counts.wayMedian).toBeLessThan(1.5);
      // A lane that leaves a road or the square is few: lanes branch from lanes.
      const leaving = part.lanes.filter((lane) => lane.toLane < 0).length;
      expect(leaving).toBeLessThan(part.lanes.length / 8);
    }
  });

  test("the plan's check finds a lane that ends at no gate, a lane that leads round to itself, and too many stretches for the parcels", () => {
    expect(treeFaults({ town: 3, lanes: [stretch(0, -1), stretch(1, 0)], cuts: [gated(1), gated(0)] })).toEqual([]);
    expect(treeFaults({ town: 3, lanes: [stretch(0, -1), stretch(1, 0)], cuts: [gated(0), gated(0)] })).toEqual([
      "lanes of town 3: lane 1 ends at no gate",
    ]);
    expect(treeFaults({ town: 3, lanes: [stretch(0, 1), stretch(1, 0)], cuts: [gated(0), gated(1)] })).toEqual([
      "lanes of town 3: lane 0 leads round to itself",
      "lanes of town 3: lane 1 leads round to itself",
    ]);
    expect(treeFaults({ town: 3, lanes: [stretch(0, -1), stretch(1, 0), stretch(2, 1)], cuts: [gated(2)] })).toEqual([
      "lanes of town 3: 3 stretches for 1 parcels",
    ]);
  });

  test("of the lanes grown, only those a gate is on or that lead on to one are kept, numbered anew with the parcels' ways", () => {
    const way = [3, 1, 0].map((id) => ({ on: "lane", id, length: 1 }) as const);
    const parcel = { ...gated(0).parcel, way };
    const kept = settled(
      [stretch(0, -1), stretch(1, 0), stretch(2, 1), stretch(3, 1)],
      [{ parcel, outline: new Outline(0, 0) }],
    );
    expect(kept.lanes.map((l) => [l.id, l.toLane])).toEqual([
      [0, -1],
      [1, 0],
      [2, 1],
    ]);
    expect(kept.cuts[0]?.parcel.way.map((s) => s.id)).toEqual([2, 1, 0]);
    expect(treeFaults({ town: 0, ...kept })).toEqual(["lanes of town 0: 3 stretches for 1 parcels"]);
  });

  test("home parcels are about 19,000 tiles, no two the same shape, and cover well under half the land near their town", () => {
    for (const part of [metro, small]) {
      const areas = part.cuts.map((c) => c.parcel.area);
      const mean = areas.reduce((a, b) => a + b, 0) / areas.length;
      expect(mean).toBeGreaterThan(16_000);
      expect(mean).toBeLessThan(23_000);
      expect(new Set(part.cuts.map((c) => c.parcel.hash)).size).toBe(part.cuts.length);
      const town = layout.towns[part.town];
      if (town === undefined) throw new Error("no town");
      const near = Math.PI * (town.home * town.home - town.ground * town.ground);
      expect(areas.reduce((a, b) => a + b, 0) / near).toBeLessThan(0.45);
    }
  });

  test("a gate's way is a list of stretches of lane and road, each with its length, from the gate to the town's square", () => {
    for (const cut of metro.cuts.slice(0, 30)) {
      const { way } = cut.parcel;
      expect(way.length).toBeGreaterThan(0);
      expect(way[0]?.on).toBe("lane");
      for (const s of way) expect(s.length).toBeGreaterThanOrEqual(0);
    }
  });

  test("a page given the base, the waters and a town's part as bytes has the same plan and the same land as the world", () => {
    const base = readBase(baseBytes({ towns: layout.towns, roads: layout.roads }));
    const page = openRegion(game, 7, { base, waters: readWaters(watersBytes(land.waters), 7), works: false });
    page.layout.addTown(readTown(townBytes(metro)));
    expect(page.layout.townParts[0]?.cuts.map((c) => c.parcel)).toEqual(metro.cuts.map((c) => c.parcel));
    const t = layout.town;
    for (let dy = -40; dy <= 40; dy += 8)
      for (let dx = -40; dx <= 40; dx += 8) {
        const [cx, cy] = [Math.floor(t.x / LAND_CHUNK) + dx, Math.floor(t.y / LAND_CHUNK) + dy];
        expect(Bun.hash.crc32(page.land.chunk(cx, cy))).toBe(Bun.hash.crc32(land.chunk(cx, cy)));
        expect(Bun.hash.crc32(page.land.more(cx, cy))).toBe(Bun.hash.crc32(land.more(cx, cy)));
      }
    // A parcel is found by where it lies on the page as on the world.
    const cut = metro.cuts[5];
    const gate = cut?.parcel.gate;
    if (cut === undefined || gate === null || gate === undefined) throw new Error("no gate");
    expect(page.layout.siteAt(gate.x, gate.y)?.n).toBe(cut.parcel.n);
    expect(layout.siteAt(gate.x, gate.y)?.n).toBe(cut.parcel.n);
  });

  test("second-base and frontier parcels are cut from the country at their own sizes, beyond the towns' home parcels", () => {
    const t = layout.town;
    const [i, j] = [Math.floor((t.x + 3200) / STRETCH), Math.floor(t.y / STRETCH)];
    const second = wideCells(
      "second",
      layout.towns,
      land.seed,
      i * STRETCH,
      j * STRETCH,
      (i + 1) * STRETCH,
      (j + 1) * STRETCH,
    );
    expect(second.length).toBeGreaterThan(10);
    const cuts = second.slice(0, 4).flatMap((cell) => cutWide(land, cell, "second", layout.towns) ?? []);
    expect(cuts.length).toBeGreaterThan(0);
    for (const cut of cuts) {
      expect(cut.parcel.area).toBeGreaterThanOrEqual(WIDE.second.least);
      expect(cut.parcel.area).toBeLessThanOrEqual(WIDE.second.most);
      expect(cut.parcel.gate).toBeNull();
    }
    const meeting = metro.cuts.filter((h) =>
      cuts.some(
        (c) =>
          h.parcel.x < c.parcel.x + c.parcel.w &&
          c.parcel.x < h.parcel.x + h.parcel.w &&
          h.parcel.y < c.parcel.y + c.parcel.h &&
          c.parcel.y < h.parcel.y + h.parcel.h,
      ),
    );
    expect(parcelFaults(region, cuts, needs)).toEqual([]);
    expect(overlaps([...cuts, ...meeting])).toEqual([]);
  });

  test("a player's plots are a list, and the rule of one home plot each is one line", () => {
    const home = metro.cuts[0]?.parcel.n ?? 0;
    expect(mayClaimHome([])).toBe(true);
    expect(mayClaimHome([home])).toBe(false);
    expect(mayClaimHome([parcelId("second", 100, 100)])).toBe(true);
    expect(cellOf(1, 1, HOME_STEP, 400).corners.length).toBeGreaterThan(3);
  });
});

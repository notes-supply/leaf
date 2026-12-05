import { describe, expect, test } from "bun:test";
/**
 * What the region's tests hold over many seeds, or over a whole country or town tile by tile, at a
 * landing (`bun run landing`), and not in every run of the gate: the gate holds each
 * claim over many seeds on one of them, and pins the test region's land and plan by their hashes, so
 * that any change to them fails it until this has run. Run it alone with
 * `bun test ./packages/region/test/seeds.landing.ts`.
 *
 * - The plan's towns and roads tile by tile, on the test region and four more seeds: dear to work out
 *   where they are not kept (half a minute a seed). The bases are kept on disk (`cache.ts`). The test
 *   region's lanes and home parcels round two towns, tile by tile. And that a town's part is the same
 *   worked out alone on a fresh region as after another town's: a town's lanes are grown whole, which
 *   takes some seconds. `plan.test.ts` pins the test region's plan by a hash. And what the whole
 *   plan of the world's seed holds in memory, every town's part in it (`held.ts`): the gate holds
 *   the towns whose parts are kept; here those that are not are worked out first, a town after
 *   another, which takes minutes where the region's code has changed since (`bun run bake
 *   whole` before it does it in a little over one, side by side). And a frontier cell of the
 *   country cut cheaply (`wide.ts`) held to the straight cut of it (`straight.ts`), tile for tile.
 * - Whole countries' rivers walked (`rivers.test.ts` holds seed 0): on four more seeds, and on the
 *   four where the check over twenty-one regions found a mouth drawn on past the river (seed 3, a
 *   lake's water running out and back into it; seed 5, a river coming into a lake at the square it
 *   spills from; seeds 10 and 16, mouths at the sea turning back over their own river); and no reach
 *   that leaves a lake comes back into it, on five seeds.
 * - The test region's land ends at the sea and is a country (`land.test.ts` pins it by a hash), and
 *   its rivers' channels near the town are water, shallows or a bridge, tile by tile; beside all its
 *   rivers no bank makes a rock face, and the bank's wave moves the bank alone.
 * - A tile read alone is its chunk's (`tile.test.ts` holds seed 0), shores and banks never run straight
 *   (`seams.test.ts` holds seed 7), a river begins as a brook (`brooks.test.ts` holds seed 7), and a
 *   rock face is a run of six tiles or more (`faces.test.ts` holds seed 7): each on more seeds.
 *
 * The tests are those of the gate's files, moved here whole; what one holds on more than one seed is
 * said once, in `seeded.ts`.
 */

import { keptRegion, keptTown } from "../src/cache.ts";
import {
  fieldOf,
  groundNumber,
  Held,
  Land,
  MORE,
  openRegion,
  type Outline,
  REGION,
  type Region,
  STARTER,
  workTown,
} from "../src/index.ts";
import { noRiver } from "../src/waters.ts";
import { cutWide, wideCells } from "../src/wide.ts";
import { selfLakes } from "./check.ts";
import { heldSaid, MB, planHeld, WHOLE_MOST_MB } from "./held.ts";
import { joinFaults, laneFaults, overlaps, parcelFaults, roadFaults, townFaults } from "./planchecks.ts";
import { reachPoints, squareOf } from "./reaches.ts";
import { bySeed, quick } from "./regions.ts";
import { brooksHold, facesHold, riversAsDrawn, shoresHold, tilesHold } from "./seeded.ts";
import { straight, told } from "./straight.ts";

const game = STARTER;
/** The land of every seed the tests of the land read, opened once: most are read by more than one. */
const landOf = bySeed([0, 1, 2, 3, 5, 6, 7, 10, 14, 16, 17, 20], (seed) => new Land(seed, game.land));
/** Four more seeds' regions, their plans' bases kept on disk. */
const others = new Map([0, 3, 12, 20].map((seed) => [seed, keptRegion(game, seed, undefined, false)]));

/** The hash of each parcel's outline. */
const hashes = (cuts: readonly { outline: Outline }[]): number[] => cuts.map((c) => Bun.hash.crc32(c.outline.box()));

function none(seed: number): never {
  throw new Error(`No region of seed ${seed}.`);
}

/** A region's plan: it has 24 to 40 smaller towns far enough apart, each joined to the metropolis by roads that keep to dry ground but where they cross on a bridge or at a ford, tile by tile. */
function townsAndRoads(r: Region): void {
  expect(townFaults(r.layout)).toEqual([]);
  expect(joinFaults(r.layout)).toEqual([]);
  // Tile by tile within 3,000 tiles of the metropolis, and every bridge and ford anywhere: the check over seeds 0 to 20 looks at every tile.
  const near = { x: r.layout.town.x, y: r.layout.town.y, r: 3000 };
  expect(r.layout.roads.flatMap((road) => roadFaults(r, road, near)).slice(0, 5)).toEqual([]);
  // Each town records the kind of ground it chose, and stands on its own square.
  for (const t of r.layout.towns) {
    expect(t.kind === "metropolis").toBe(t.id === 0);
    expect(r.land.at(t.x, t.y)).toBe(r.land.parts.road);
  }
  expect(r.land.at(Math.floor(r.layout.arrival(12).x), Math.floor(r.layout.arrival(12).y))).toBe(r.land.parts.road);
}

describe("the plan", () => {
  for (const seed of [0, 3, 12, 20])
    test(`seed ${seed}: has 24 to 40 smaller towns far enough apart, each joined to the metropolis by roads that keep to dry ground but where they cross on a bridge or at a ford, tile by tile`, () =>
      townsAndRoads(others.get(seed) ?? none(seed)));

  test("seed 7: has 24 to 40 smaller towns far enough apart, each joined to the metropolis by roads that keep to dry ground but where they cross on a bridge or at a ford, tile by tile", () => {
    // The test region as `plan.test.ts` opens it: its base, and the metropolis's and the first smaller town's parts laid.
    const r = keptRegion(game, 7);
    keptTown(game, r, 0);
    keptTown(game, r, 1);
    townsAndRoads(r);
  });

  test("round the metropolis and a smaller town: lanes on dry land, and home parcels that never overlap, keep off roads, water, rock faces and towns' own ground, and have what a home needs, a gate and a way", () => {
    // The test region as `plan.test.ts` opens it: its base, and the metropolis's and the first smaller town's parts.
    const region = keptRegion(game, 7);
    const needs = game.needs;
    const metro = keptTown(game, region, 0);
    const small = keptTown(game, region, 1);
    for (const part of [metro, small]) {
      expect(part.cuts.length).toBeGreaterThan(part.town === 0 ? 250 : 60);
      // Every two parcels for overlaps; every eighth parcel and lane tile by tile (the check over seeds 0 to 20 looks at all).
      expect(overlaps(part.cuts)).toEqual([]);
      const lanes = part.lanes.filter((_, k) => k % 8 === 0);
      expect(lanes.flatMap((lane) => laneFaults(region, lane)).slice(0, 5)).toEqual([]);
      const cuts = part.cuts.filter((_, k) => k % 8 === 0);
      expect(parcelFaults(region, cuts, needs).slice(0, 5)).toEqual([]);
    }
  });

  test("the parcels and lanes round one town are the same whether or not another town's have been made", () => {
    // The test region's first smaller town, kept after its metropolis was worked out on the same land; and worked out here on a fresh region, alone.
    const region = keptRegion(game, 7);
    keptTown(game, region, 0);
    const small = keptTown(game, region, 1);
    const { towns, roads } = region.layout;
    const fresh = openRegion(game, 7, { base: { towns, roads } });
    const town = fresh.layout.towns[small.town] ?? none(7);
    const alone = workTown(fresh.land, town, roads, game.needs);
    expect(alone.lanes).toEqual([...small.lanes]);
    expect(alone.cuts.map((c) => c.parcel)).toEqual(small.cuts.map((c) => c.parcel));
    expect(hashes(alone.cuts)).toEqual(hashes(small.cuts));
  }, 120_000);
});

describe("the country's parcels", () => {
  test("seed 7: a frontier cell on the coast is cut the same, tile for tile, as when every tile of its box is asked everything", () => {
    const region = keptRegion(game, 7, undefined, false);
    const { land } = region;
    const { towns } = region.layout;
    const held = new Held(land);
    // The stretches down the region's west coast, until a cell of one gives a parcel.
    for (let j = 4; j < 12; j++)
      for (const cell of wideCells("frontier", towns, 7, 2 * 4096, j * 4096, 3 * 4096, (j + 1) * 4096)) {
        const cut = cutWide(land, cell, "frontier", towns, held);
        if (cut === null) continue;
        expect(told(cut)).toBe(told(straight(land, cell, "frontier", towns)));
        return;
      }
    throw new Error("no frontier cell down the west coast gave a parcel");
  });
});

describe("what the plan holds", () => {
  test("seed 7: the whole plan, every town's part in it, is held in at most 28 MB", () => {
    const region = keptRegion(game, 7);
    for (const town of region.layout.towns) keptTown(game, region, town.id);
    const held = planHeld(game, 7);
    console.log(heldSaid(held));
    expect(held.towns).toBe(held.of);
    expect(held.parcels).toBeGreaterThan(4000);
    expect(held.bytes / MB).toBeLessThan(WHOLE_MOST_MB);
  }, 900_000);
});

describe("the rivers as drawn", () => {
  for (const seed of [1, 2, 14, 17])
    test(`seed ${seed}: none crosses, none rises, and every mouth is in water`, () => riversAsDrawn(landOf(seed)));
});

describe("mouths", () => {
  for (const [seed, where] of [
    [3, "46704, 28648"],
    [5, "22467, 14889"],
    [10, "46710, 50269"],
    [16, "16242, 41376"],
  ] as const)
    test(`seed ${seed}: at ${where} and everywhere else, no mouth crosses or touches a river, and every river that leaves a lake leaves its water`, () =>
      riversAsDrawn(landOf(seed)));
});

describe("a lake's outflow", () => {
  test("no reach leaves a lake and comes back into the same lake: lake 30 on seed 3 at 46139, 28842, and the others found on seeds 0, 3 and 10, and none on seeds 6 and 7", () => {
    for (const seed of [0, 3, 6, 7, 10]) expect({ seed, back: selfLakes(landOf(seed)) }).toEqual({ seed, back: [] });
  });
});

describe("one tile, one answer", () => {
  for (const seed of [1, 2, 14, 20])
    test(`seed ${seed}: a tile read alone is its chunk's, ground and more, along rivers, on lake shores and across squares' edges`, () =>
      tilesHold(quick(game, seed)));
});

describe("shores and banks", () => {
  for (const seed of [0, 1, 6, 20])
    test(`seed ${seed}: none runs straight for more than 8 tiles, and none leaves a pool or an islet of under 6 tiles beside it, where lakes' squares meet the land and along rivers`, () =>
      shoresHold(landOf(seed)));
});

describe("a river's source", () => {
  for (const seed of [0, 2, 6, 20])
    test(`seed ${seed}: every river's first 40 tiles from its source are shallows, joined across or down, and its first link widens`, () =>
      brooksHold(landOf(seed)));
});

describe("rock faces", () => {
  for (const seed of [1, 20])
    test(`seed ${seed}: on its highest ground every rock face is a run of six tiles or more`, () =>
      facesHold(landOf(seed)));
});

describe("the land", () => {
  test("ends at the sea on every side, is mostly land inside, and is a country: woods, open ground, rivers, lakes, marsh, rock, beaches and rock faces", () => {
    // The test region as `land.test.ts` opens it.
    const { land } = keptRegion(game, 7);
    const parts = land.parts;
    const id = groundNumber;
    for (let k = 0; k < REGION; k += 1021)
      for (const [x, y] of [
        [k, 0],
        [k, REGION - 1],
        [0, k],
        [REGION - 1, k],
      ] as const)
        expect(land.natural(x, y)).toBe(parts.water);
    expect(land.at(-5, 40)).toBe(parts.water);
    expect(land.at(REGION + 5, 40)).toBe(parts.water);
    const counts = new Map<number, number>();
    for (let y = 128; y < REGION; y += 512)
      for (let x = 128; x < REGION; x += 512) counts.set(land.natural(x, y), (counts.get(land.natural(x, y)) ?? 0) + 1);
    const share = (ground: number): number => (counts.get(ground) ?? 0) / (REGION / 512) ** 2;
    expect(share(parts.water)).toBeGreaterThan(0.3);
    expect(share(parts.water)).toBeLessThan(0.75);
    for (const ground of [parts.open, parts.wood, parts.rock]) expect(share(ground)).toBeGreaterThan(0.01);
    // The rarer parts, looked for on a finer grid over the land round the middle.
    const seen = new Set<number>();
    for (let y = 12000; y < 54000; y += 61) for (let x = 12000; x < 54000; x += 619) seen.add(land.natural(x, y));
    for (const ground of [parts.shore, parts.bank, parts.face, parts.shallows, id("clay"), id("stone")])
      expect(seen).toContain(ground);
    expect(land.waters.lakes.length).toBeGreaterThan(10);
    expect(land.waters.reaches.length).toBeGreaterThan(50);
  });
});

describe("the rivers", () => {
  test("their channels are water, or shallows to wade where a stretch is shallow, or a bridge where a road crosses", () => {
    // The test region as `waters.test.ts` opens it: its base, and the metropolis's part laid.
    const region = keptRegion(game, 7);
    keptTown(game, region, 0);
    const { land, layout } = region;
    const { waters } = land;
    const parts = land.parts;
    const pointsOf = (r: { first: number; end: number }): ReturnType<typeof reachPoints> =>
      reachPoints(waters.points, r);
    let shallow = 0;
    const t = layout.town;
    for (const reach of waters.reaches)
      for (const q of pointsOf(reach).slice(1, -1)) {
        if (q.half < 3 || Math.hypot(q.x - t.x, q.y - t.y) > 4500 || (waters.lakeOf[squareOf(q.x, q.y)] ?? -1) >= 0)
          continue;
        const g = land.at(Math.floor(q.x), Math.floor(q.y));
        expect([parts.water, parts.shallows, parts.road]).toContain(g);
        if (g === parts.shallows) shallow++;
      }
    expect(shallow).toBeGreaterThan(0);
  });
});

describe("rock faces", () => {
  test("a river's own bank never makes one: no tile within twelve of a channel's edge is a rock face, beside the rivers of seed 7", () => {
    const land = landOf(7);
    const p = land.waters.points;
    const faces: string[] = [];
    for (let k = 0; k + 1 < p.x.length; k += Math.ceil(p.x.length / 400)) {
      if (p.on[k] !== 1) continue;
      const [vx, vy] = [(p.x[k + 1] ?? 0) - (p.x[k] ?? 0), (p.y[k + 1] ?? 0) - (p.y[k] ?? 0)];
      const long = Math.hypot(vx, vy) || 1;
      const half = p.half[k] ?? 0;
      for (const side of [1, -1])
        for (let out = 1; out < 12; out++) {
          const across = side * (half + out);
          const [x, y] = [
            Math.round((p.x[k] ?? 0) - (vy / long) * across),
            Math.round((p.y[k] ?? 0) + (vx / long) * across),
          ];
          if (land.at(x, y) === land.parts.face) faces.push(`${x},${y}`);
        }
    }
    expect(faces.slice(0, 5)).toEqual([]);
  });
});

describe("shores and banks", () => {
  test("the bank's wave moves the bank alone: across the rivers of seed 7, a river tile is as deep as by its channel's own edge", () => {
    const land = landOf(7);
    const { waters } = land;
    const p = waters.points;
    const near = noRiver();
    const one = { ground: 0, more: new Uint8Array(MORE.bytes) };
    const wrong: string[] = [];
    let looked = 0;
    for (let k = 0; k + 1 < p.x.length; k += Math.ceil(p.x.length / 300)) {
      if (p.on[k] !== 1) continue;
      for (let dy = -8; dy <= 8; dy++)
        for (let dx = -8; dx <= 8; dx++) {
          const [x, y] = [Math.round(p.x[k] ?? 0) + dx, Math.round(p.y[k] ?? 0) + dy];
          land.read(x, y, one);
          const kind = one.more[MORE.kind] ?? 0;
          if (one.ground !== land.parts.water || (kind & MORE.water.river) === 0) continue;
          waters.nearest(x, y, waters.near(Math.floor(x / 256), Math.floor(y / 256)) ?? [], near);
          const own = Math.min(7, Math.max(0, Math.round((-near.u / Math.max(1, near.half)) * 6)));
          looked++;
          if (fieldOf(kind, MORE.water.depth) !== own) wrong.push(`${x},${y}`);
        }
    }
    expect(looked).toBeGreaterThan(2000);
    expect(wrong.slice(0, 5)).toEqual([]);
  });
});

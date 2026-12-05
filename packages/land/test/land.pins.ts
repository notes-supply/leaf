import { describe, expect, test } from "bun:test";

/**
 * The test region's land (seed 7): pinned to `LAND_VERSION` by a hash, the same for the same seed,
 * read alone as in its chunks, without speckle, and costing by the chunk read. That it ends at the sea
 * and is a whole country of every part is looked for over the whole of it, at the landing
 * (`seeds.landing.ts`): any change to it is caught here by the pin.
 */
import { keptRegion } from "../src/cache.ts";
import {
  BUILDABLE,
  type Game,
  gameOf,
  groundNumber,
  Land,
  LAND_CHUNK,
  LAND_VERSION,
  MORE,
  openRegion,
  type Region,
  STARTER,
  STARTER_LAND,
} from "../src/index.ts";

const game = STARTER;
const region = keptRegion(game, 7);
const { land, layout } = region;
/** The test region's plan's base: its towns and roads, given to a region of the same seed under other content. */
const base = { towns: layout.towns, roads: layout.roads };

/**
 * The hash of the test region's land under each `LAND_VERSION`, a line for each: what the content
 * says the land is made of (its parts' grounds, every resource's lies, what every home parcel holds
 * at least), its waters (every river's line, its level and width, and every lake), grounds and more
 * of chunks over the country (with the roads and squares of the plan laid on it, and the copses,
 * meadows and resources its towns' country is given), and grounds read alone. When the test fails, the land
 * has changed: give LAND_VERSION the next number and add the new hash here beside it. A line is
 * never edited once it has shipped.
 */
const LANDS: Readonly<Record<number, number>> = { 2: 3716053006, 3: 193451341, 4: 4202794812, 5: 3880227680 };

/** The chunks the land's hash is made of: the town's, open country, woods, rivers, hills and the shore, by a spiral out from the middle. */
const SAMPLED = Array.from({ length: 48 }, (_, k) => {
  const far = 40 + k * 14;
  const turn = k * 2.4;
  return [1024 + Math.round(Math.cos(turn) * far), 1024 + Math.round(Math.sin(turn) * far)] as const;
});

/** The hash pinned to `LAND_VERSION` of a game's land on a region of it: the content's land, its waters, sampled chunks, and tiles read alone. */
function landHash(of: Game, made: Region): number {
  const hash = new Bun.CryptoHasher("sha256");
  hash.update(JSON.stringify(of.land));
  const { points, lakes, lakeOf } = made.land.waters;
  for (const line of [points.x, points.y, points.level, points.half, points.shallow, points.on, lakes])
    hash.update(new Float64Array(line));
  hash.update(new Int32Array(lakeOf));
  for (const [cx, cy] of SAMPLED) {
    hash.update(made.land.chunk(cx, cy));
    hash.update(made.land.more(cx, cy));
  }
  const alone = Array.from({ length: 400 }, (_, k) => made.land.natural(4000 + k * 151, 6000 + ((k * 7919) % 52000)));
  hash.update(new Uint8Array(alone));
  return new DataView(hash.digest().buffer).getUint32(0);
}

describe("the land", () => {
  test("is pinned to LAND_VERSION by the hash of what the content says it is made of, the test region's waters, its chunks and tiles read alone", () => {
    const made = landHash(game, region);
    expect({ version: LAND_VERSION, made }).toEqual({ version: LAND_VERSION, made: LANDS[LAND_VERSION] ?? -1 });
    const numbers = Object.keys(LANDS).map(Number);
    expect(Math.max(...numbers)).toBe(LAND_VERSION);
    expect(new Set(Object.values(LANDS)).size).toBe(numbers.length);
  });

  test("changing what the content says the land is made of without a new number fails the pin: what a home parcel holds at least (14 tiles more of each), where a resource lies, a part's ground", () => {
    const wider = STARTER_LAND.least.map((least) => ({ ...least, least: least.least + 14 }));
    const clay = groundNumber("clay");
    const resources = STARTER_LAND.resources.map((r) => (r.ground === clay ? { ...r, share: 0.12 } : r));
    for (const data of [
      { ...STARTER_LAND, least: wider },
      { ...STARTER_LAND, resources },
      { ...STARTER_LAND, parts: { ...STARTER_LAND.parts, shore: groundNumber("grass") } },
    ]) {
      const other = gameOf(data, BUILDABLE);
      expect(landHash(other, openRegion(other, 7, { base, works: false }))).not.toBe(LANDS[LAND_VERSION]);
    }
  });

  test("is the same for the same seed, and another for another", () => {
    const again = openRegion(game, 7, { base, works: false }).land;
    const other = new Land(8, game.land);
    let differs = 0;
    for (const [cx, cy] of SAMPLED.slice(0, 12)) {
      expect(again.chunk(cx, cy)).toEqual(land.chunk(cx, cy));
      expect(again.more(cx, cy)).toEqual(land.more(cx, cy));
      if (other.chunk(cx, cy).some((ground, i) => ground !== land.chunk(cx, cy)[i])) differs++;
    }
    expect(differs).toBeGreaterThan(0);
  });

  test("a tile read alone is the tile its chunk holds, and chunks meet without a seam", () => {
    const t = layout.town;
    for (const [x, y] of [
      [t.x, t.y],
      [t.x - 192, t.y + 108],
      [t.x + 3001, t.y - 2000],
      [t.x - 1, t.y + 31],
    ] as const)
      expect(land.at(x, y)).toBe(land.chunk(x >> 5, y >> 5)[(y & 31) * LAND_CHUNK + (x & 31)] ?? -1);
    // Along the line where two chunks meet, the ground changes no more often than along the line beside it.
    let across = 0;
    let beside = 0;
    for (let x = t.x - 3000; x < t.x + 3000; x++) {
      if (land.at(x, t.y + 63) !== land.at(x, t.y + 64)) across++;
      if (land.at(x, t.y + 61) !== land.at(x, t.y + 62)) beside++;
    }
    expect(across).toBeLessThan(beside * 2 + 40);
  });

  test("has no speckle: next to nearly every tile is a tile of the same ground", () => {
    let alone = 0;
    let all = 0;
    const t = layout.town;
    for (let y = t.y + 400; y < t.y + 700; y++)
      for (let x = t.x - 900; x < t.x - 600; x++) {
        const here = land.at(x, y);
        const same = [land.at(x + 1, y), land.at(x - 1, y), land.at(x, y + 1), land.at(x, y - 1)].filter(
          (n) => n === here,
        );
        if (same.length === 0) alone++;
        all++;
      }
    expect(alone / all).toBeLessThan(0.002);
  });

  test("costs by the chunk read, never by the region, and a tree stands only on wood", () => {
    const fresh = new Land(9, game.land);
    const began = performance.now();
    for (let cy = 1000; cy < 1010; cy++) for (let cx = 1000; cx < 1010; cx++) fresh.chunk(cx, cy);
    // 100 chunks: about 30 ms measured. The limit only catches a chunk that has become slow to make.
    expect(performance.now() - began).toBeLessThan(400);
    for (let cy = 1000; cy < 1010; cy++)
      for (let cx = 1000; cx < 1010; cx++) {
        const [ground, more] = [fresh.chunk(cx, cy), fresh.more(cx, cy)];
        ground.forEach((g, i) => {
          if (((more[i * MORE.bytes + MORE.tree] ?? 0) & MORE.trunk.here) !== 0) expect(g).toBe(fresh.parts.wood);
        });
      }
  });
});

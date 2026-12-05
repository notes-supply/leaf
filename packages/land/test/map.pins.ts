import { describe, expect, test } from "bun:test";
/**
 * The region's maps (`map.ts`), as the plan carries them and as a page with none works them out:
 * the same, texel for texel; a texel what the land's own reading of its middle says; and a map
 * that is not whole, or not this region's, never read.
 */

import { keptMap, keptRegion, keptWaters } from "../src/cache.ts";
import {
  baseBytes,
  LIT,
  MAP_KINDS,
  mapGrounds,
  type MapKind,
  mapShape,
  MapWork,
  openRegion,
  readBase,
  readMap,
  readWaters,
  REGION,
  type Region,
  STARTER,
  TEXEL,
} from "../src/index.ts";

const SEED = 7;
const game = STARTER;
/** The test region as the plan's work has it, its base kept; and as a page opens it: on the base and the waters as bytes, working nothing out. */
const kept = keptRegion(game, SEED, undefined, false);
const page = openRegion(game, SEED, {
  base: readBase(baseBytes(kept.layout)),
  waters: readWaters(keptWaters(game, SEED), SEED),
  works: false,
});

/** A map as the plan keeps it, read as a page reads it. */
function carried(kind: MapKind): Uint8Array {
  const texels = readMap(keptMap(game, kept, kind), SEED, kind, page.layout.town);
  if (texels === null) throw new Error(`the kept map of the ${kind} is not whole`);
  return texels;
}

/** A map as a page with none works it out (`RegionMap`): a few rows a turn from the middle outward, lit as they are read, then lit whole and drawn over. */
function ownOf(region: Region, kind: MapKind): MapWork {
  const work = new MapWork(region.land, region.layout, kind);
  const half = work.shape.side / 2;
  for (let done = 0; done < half;) {
    const turn = Math.min(half, done + 7);
    for (let k = done; k < turn; k++) {
      work.read(half - 1 - k);
      work.read(half + k);
    }
    work.light(half - turn, half - done + 1);
    work.light(half + done - 1, half + turn);
    done = turn;
  }
  work.light(0, work.shape.side);
  work.over();
  return work;
}

/** How many texels of two maps differ. */
const differing = (a: Uint8Array, b: Uint8Array): number =>
  a.reduce((sum, texel, k) => sum + (texel === b[k] ? 0 : 1), Math.abs(a.length - b.length));

describe("the region's maps", () => {
  test("a carried map's texels are, texel for texel, what a page with none works out for itself: both maps, read a few rows a turn from the middle outward on a region opened as a page opens it", () => {
    for (const kind of MAP_KINDS) {
      const own = ownOf(page, kind);
      expect(own.shape).toEqual(mapShape(kind, page.layout.town));
      expect([kind, differing(own.texels, carried(kind))]).toEqual([kind, 0]);
    }
  });

  test("a texel is the land's own reading of its middle (`Land.sketch`), lit by how the land falls across it: held at a spread of the region's texels that no river, road or square is drawn over", () => {
    const texels = carried("region");
    const { side, tiles } = mapShape("region", page.layout.town);
    const grounds = mapGrounds(page.land.parts);
    const out = { h: 0 };
    const at = (x: number, y: number): { ground: number; h: number } => {
      const [cx, cy] = [Math.max(0, Math.min(side - 1, x)), Math.max(0, Math.min(side - 1, y))];
      const ground = page.land.sketch(cx * tiles + tiles / 2, cy * tiles + tiles / 2, out);
      return { ground, h: out.h };
    };
    let [held, faults] = [0, 0];
    for (let y = 5; y < side; y += 29)
      for (let x = 3; x < side; x += 37) {
        const texel = texels[y * side + x] ?? 0;
        const here = at(x, y);
        // Drawn over, where the land's own reading is another ground: a river, a road, a square.
        if (grounds[texel & TEXEL.parts] !== here.ground) continue;
        held++;
        const lit = (texel >> TEXEL.lit) & TEXEL.lights;
        const fall = at(x + 1, y).h - at(x - 1, y).h + at(x, y + 1).h - at(x, y - 1).h;
        // A step of a level (0.02) over 64 tiles is four fifths of a texel's tiles in the map's steps: lit only where the land rises, in shade only where it falls or the sea is deep.
        if (lit === LIT.light && fall <= 0) faults++;
        if (lit === LIT.shade && fall >= 0 && here.h > -0.012) faults++;
      }
    expect(held).toBeGreaterThan(700);
    expect(faults).toBe(0);
  });

  test("the region's map lies over the whole region, and the town's round the metropolis and on the region, each marking where a town's own ground ends", () => {
    const [far, near] = [mapShape("region", page.layout.town), mapShape("town", page.layout.town)];
    expect([far.x0, far.y0, far.side * far.tiles]).toEqual([0, 0, REGION]);
    const span = near.side * near.tiles;
    expect(Math.abs(near.x0 + span / 2 - page.layout.town.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(near.y0 + span / 2 - page.layout.town.y)).toBeLessThanOrEqual(1);
    for (const kind of MAP_KINDS) expect(carried(kind).some((texel) => (texel & TEXEL.own) !== 0)).toBe(true);
  });

  test("a map that is cut short, of another seed, of the other kind, or with one texel changed is not read: whoever is given it works its own out", () => {
    const bytes = keptMap(game, kept, "town");
    const { town } = page.layout;
    expect(readMap(bytes, SEED, "town", town)).not.toBeNull();
    expect(readMap(bytes.subarray(0, bytes.length - 8), SEED, "town", town)).toBeNull();
    expect(readMap(bytes, SEED + 1, "town", town)).toBeNull();
    expect(readMap(bytes, SEED, "region", town)).toBeNull();
    expect(readMap(bytes, SEED, "town", { x: town.x + 16, y: town.y })).toBeNull();
    const changed = bytes.slice();
    changed[changed.length - 100] = (changed[changed.length - 100] ?? 0) ^ 1;
    expect(readMap(changed, SEED, "town", town)).toBeNull();
    expect(readMap(new Uint8Array(40), SEED, "town", town)).toBeNull();
  });
});

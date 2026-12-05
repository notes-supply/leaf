import { describe, expect, test } from "bun:test";
/**
 * A tree's trunk is solid exactly where it is drawn, on seeds 0 and 7. (Outworks' file also held
 * that a found way can be walked; Leaf walks by its own way-finder, `walk.ts` says why.)
 */

import { keptRegion } from "../src/cache.ts";
import { squareAt, treeOf } from "../src/cover.ts";
import { fieldOf, LAND_CHUNK, MORE, PX, Solids, STARTER } from "../src/index.ts";
import { bySeed, quick } from "./regions.ts";

const game = STARTER;
/** The seeds the tests walk on: the same test on three more is held at the landing (`seeds.landing.ts`). */
const SEEDS = [0, 7] as const;
/**
 * Each seed's region, opened once: each serves more than one test. Seed 7's is the test region, its
 * plan's base read from disk (`tools/bake.ts` keeps it), which costs less than placing its towns.
 */
const regionOf = bySeed(SEEDS, (seed) => (seed === 7 ? keptRegion(game, 7, undefined, false) : quick(game, seed)));

describe("a trunk", () => {
  test("is solid exactly where it is drawn: a square's tree is solid only where its own trunk is stored, as its tile holds it", () => {
    for (const seed of [0, 7]) {
      const region = regionOf(seed);
      const { land } = region;
      const [cx0, cy0] = [
        Math.floor(region.layout.town.x / LAND_CHUNK) + 20,
        Math.floor(region.layout.town.y / LAND_CHUNK),
      ];
      for (let cy = cy0; cy < cy0 + 6; cy++)
        for (let cx = cx0; cx < cx0 + 6; cx++) {
          const more = land.more(cx, cy);
          const [px0, py0] = [cx * LAND_CHUNK * PX, cy * LAND_CHUNK * PX];
          for (let sy = py0 / 32; sy < (py0 + LAND_CHUNK * PX) / 32; sy++) {
            const [first] = squareAt(px0, sy * 32, seed);
            for (let sx = first; sx <= first + 16; sx++) {
              const t = treeOf(sx, sy, seed);
              const [lx, ly] = [(t.fx >> 4) - cx * LAND_CHUNK, (t.fy >> 4) - cy * LAND_CHUNK];
              if (lx < 0 || ly < 0 || lx >= LAND_CHUNK || ly >= LAND_CHUNK) continue;
              const b = more[(ly * LAND_CHUNK + lx) * MORE.bytes + MORE.tree] ?? 0;
              const drawn =
                (b & MORE.trunk.here) !== 0
                  ? {
                      x: (t.fx >> 4) * PX + fieldOf(b, MORE.trunk.fx) * 2,
                      y: (t.fy >> 4) * PX + fieldOf(b, MORE.trunk.fy) * 2,
                    }
                  : null;
              const solid = land.treeAt(t.fx, t.fy - 1);
              // Solid where its trunk is drawn, at the very foot drawn; else not at all.
              expect(solid === null ? null : { x: solid.fx, y: solid.fy }).toEqual(drawn === null ? null : drawn);
              if (drawn !== null) expect(drawn).toEqual({ x: t.fx, y: t.fy });
            }
          }
        }
    }
  });

  test("the review's case on seed 0: the tile at 36932, 11011 holds one trunk, and no second place is solid for it", () => {
    const region = regionOf(0);
    const solid = new Solids(region);
    const b =
      region.land.more(36932 >> 5, 11011 >> 5)[((11011 & 31) * LAND_CHUNK + (36932 & 31)) * MORE.bytes + MORE.tree] ??
      0;
    const drawn = { x: 36932 * PX + fieldOf(b, MORE.trunk.fx) * 2, y: 11011 * PX + fieldOf(b, MORE.trunk.fy) * 2 };
    // Every point of the tile and the tiles round it that is solid for a trunk lies in a drawn trunk's foot.
    for (let y = 11010 * PX; y < 11013 * PX; y++)
      for (let x = 36931 * PX; x < 36934 * PX; x++) {
        const tree = region.land.treeAt(x, y);
        if (tree === null || solid.at(x, y) === null) continue;
        const tb =
          region.land.more(tree.tx >> 5, tree.ty >> 5)[
            ((tree.ty & 31) * LAND_CHUNK + (tree.tx & 31)) * MORE.bytes + MORE.tree
          ] ?? 0;
        expect({ x: tree.fx, y: tree.fy }).toEqual({
          x: tree.tx * PX + fieldOf(tb, MORE.trunk.fx) * 2,
          y: tree.ty * PX + fieldOf(tb, MORE.trunk.fy) * 2,
        });
      }
    if ((b & MORE.trunk.here) !== 0)
      expect(region.land.treeAt(drawn.x, drawn.y - 1)).toMatchObject({ fx: drawn.x, fy: drawn.y });
  });
});

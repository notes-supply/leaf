import { describe, expect, test } from "bun:test";

/**
 * The land names no ground of the content: made-up content whose land is made of other grounds is
 * the same land tile by tile in those grounds; and a resource the land has never heard of lies where
 * it says.
 */
import { keptRegion } from "../src/cache.ts";
import { gameOf, openRegion, type Region, seedOf, STARTER, STARTER_LAND } from "../src/index.ts";

const starterGame = STARTER;
/** The test region under the starter content, its plan's base read from disk (`tools/bake.ts` keeps it): placing its towns anew would cost more than the rest of a test. */
const starterRegion = keptRegion(starterGame, 7, undefined, false);
/** The starter region's towns, given to the regions of other content so that theirs stand in the same places. */
const base = { towns: starterRegion.layout.towns, roads: starterRegion.layout.roads };

/** Nine grounds of the made-up content's own, one for each part of the land, numbered after the starter's eleven; and whether each may be built on. */
const OTHER = {
  meadow: { number: 12, buildable: true },
  forest: { number: 13, buildable: true },
  sea: { number: 14, buildable: false },
  ford: { number: 15, buildable: false },
  beach: { number: 16, buildable: true },
  lane: { number: 17, buildable: false },
  mire: { number: 18, buildable: true },
  crag: { number: 19, buildable: true },
  cliff: { number: 20, buildable: false },
} as const;
const number = (id: keyof typeof OTHER): number => OTHER[id].number;
const PARTS = {
  open: number("meadow"),
  wood: number("forest"),
  water: number("sea"),
  shallows: number("ford"),
  shore: number("beach"),
  road: number("lane"),
  bank: number("mire"),
  rock: number("crag"),
  face: number("cliff"),
};
/** The starter's grounds and the made-up ones, 1 where one may be built on. */
const BUILDABLE_TOO = Uint8Array.from({ length: 21 }, (_, g) =>
  g === 0 ? 0 : g <= 11 ? 1 : Object.values(OTHER).some((o) => o.number === g && o.buildable) ? 1 : 0,
);

/** The region seed 7 gives under the starter content with its land made of the grounds above, every home parcel holding at least `least`. */
function regionWith(least: (typeof STARTER_LAND)["least"]): Region {
  const game = gameOf({ ...STARTER_LAND, parts: PARTS, least }, BUILDABLE_TOO);
  return openRegion(game, 7, { base, works: false });
}

describe("the land's parts", () => {
  test("made of other grounds, the land is the same tile by tile, in those grounds", () => {
    const region = regionWith([{ ground: number("forest"), least: 160, blocks: 4 }, ...STARTER_LAND.least.slice(1)]);
    const was = starterRegion.land.parts;
    const now = new Map<number, number>([
      [was.open, number("meadow")],
      [was.wood, number("forest")],
      [was.water, number("sea")],
      [was.shallows, number("ford")],
      [was.shore, number("beach")],
      [was.road, number("lane")],
      [was.bank, number("mire")],
      [was.rock, number("crag")],
      [was.face, number("cliff")],
    ]);
    // The resources are the starter's own in both, by the same numbers.
    for (const r of starterGame.land.resources) now.set(r.ground, r.ground);
    expect(new Set(now.values()).size).toBe(9 + starterGame.land.resources.length);
    // The metropolis, three smaller towns' country, and land further out.
    const sites = starterRegion.layout.towns.slice(1, 4).map((s) => [(s.x + 400) >> 5, s.y >> 5] as const);
    const t = starterRegion.layout.town;
    const seen = new Set<number>();
    for (const [cx, cy] of [[t.x >> 5, t.y >> 5], [900, 1100], [1300, 800], ...sites] as const)
      for (let dy = 0; dy < 6; dy++)
        for (let dx = 0; dx < 6; dx++) {
          const [a, b] = [starterRegion.land.chunk(cx + dx, cy + dy), region.land.chunk(cx + dx, cy + dy)];
          expect(Array.from(a, (g) => now.get(g) ?? -1)).toEqual(Array.from(b));
          expect(starterRegion.land.more(cx + dx, cy + dy)).toEqual(region.land.more(cx + dx, cy + dy));
          for (const g of a) seen.add(g);
        }
    expect(seen.size).toBeGreaterThan(4);
  });
});

/** A ground the land has never heard of, which lies in woodland from 600 tiles out, numbered after the starter's grounds. */
const MOSS = { ground: 12, in: "woodland", share: 0.3, from: 600, size: 12, seed: seedOf("glowmoss") } as const;

describe("a resource the land has never heard of", () => {
  const game = gameOf({ ...STARTER_LAND, resources: [...STARTER_LAND.resources, MOSS] }, BUILDABLE_TOO);
  const region = openRegion(game, 7, { base, works: false });
  const moss = MOSS.ground;

  test("lies where it says, in woodland and no nearer a town than it says, and nowhere else changes", () => {
    const t = region.layout.town;
    let found = 0;
    for (const [cx, cy] of [
      [t.x >> 5, t.y >> 5],
      [(t.x >> 5) + 40, (t.y >> 5) + 10],
      [(t.x >> 5) - 60, (t.y >> 5) + 70],
      [900, 1100],
      [1300, 800],
    ] as const)
      for (let dy = 0; dy < 8; dy++)
        for (let dx = 0; dx < 8; dx++) {
          const [a, b] = [starterRegion.land.chunk(cx + dx, cy + dy), region.land.chunk(cx + dx, cy + dy)];
          b.forEach((g, i) => {
            if (g !== moss) return expect(g).toBe(a[i] ?? -1);
            found++;
            // Where the moss lies, the land without it is woodland, far enough from the nearest town.
            expect(a[i]).toBe(starterRegion.land.parts.wood);
            const [x, y] = [(cx + dx) * 32 + (i % 32), (cy + dy) * 32 + Math.floor(i / 32)];
            expect(Math.min(...region.layout.towns.map((o) => Math.hypot(x - o.x, y - o.y)))).toBeGreaterThanOrEqual(
              600,
            );
          });
        }
    expect(found).toBeGreaterThan(50);
  });
});

/**
 * Regions for the tests: the test region with its plan kept on disk (`keptRegion`: its roads are dear
 * to work out), and regions of other seeds or content with their towns placed and no roads (`quick`),
 * for tests of the land that ask nothing of the roads; and `bySeed`, which opens a seed's land or
 * region once for all the tests of a file that read it.
 */
import { type Game, type Land, openRegion, placeTowns, type PlanBase, type Region } from "../src/index.ts";

/** A plan's base of towns alone: placed by the land, with no roads between them. */
export const townsOnly = (land: Land): PlanBase => ({ towns: placeTowns(land), roads: [] });

/** A region of a seed with its towns placed and no roads, which works none of the rest of its plan out. */
export const quick = (game: Game, seed: number): Region => openRegion(game, seed, { base: townsOnly, works: false });

/**
 * Something opened once for each of some seeds (a seed's land, or its region), before the tests, and
 * a lookup of it by seed: tests of one file that read the same seed share what it cost to open, as
 * nothing they do to it changes what it reads. A seed not opened is a throw.
 */
export function bySeed<T>(seeds: readonly number[], open: (seed: number) => T): (seed: number) => T {
  const opened: ReadonlyMap<number, T> = new Map(seeds.map((seed) => [seed, open(seed)]));
  return (seed) => {
    const had = opened.get(seed);
    if (had === undefined) throw new Error(`Seed ${seed} was not opened for these tests.`);
    return had;
  };
}

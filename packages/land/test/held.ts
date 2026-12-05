/**
 * What a region's plan holds in memory, measured: a region opened as the world opens its own (its
 * plan works nothing out), then each town's part read from the bytes it is kept as and added, as the
 * world takes one in. What is held is what the engine says it holds after the parts are in, less
 * what it held before: every parcel and its outline's runs, every lane and its stretches laid on
 * the land, and how the plan finds them. A part's bytes are not in it: whoever read them has let
 * them go, and a part still laid over its bytes would be counted here. The parts are read once
 * before, and that reading held until the measure is taken: what the engine makes once for reading
 * any part at all (its code for it, the shapes of what it reads) is not the plan's and is not
 * counted as it, and nothing the first reading held is let go between the two looks at the engine,
 * which would be counted as so much less.
 *
 * For the gate (`held.test.ts`: the towns whose parts are kept) and the landing
 * (`seeds.landing.ts`: every town).
 */
import { heapStats } from "bun:jsc";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { codeMark, keptName, keptRegion, PLANS } from "../src/cache.ts";
import { type Game, partKey, readTown } from "../src/index.ts";

/** What a plan was measured to hold: of how many towns' parts (of how many the region has), with how many parcels, and the bytes of all of it and of its outlines alone. */
export interface Held {
  readonly towns: number;
  readonly of: number;
  readonly parcels: number;
  readonly lanes: number;
  readonly bytes: number;
  readonly outlines: number;
}

/** What the engine holds now, in bytes, with everything nobody holds let go first. */
function heldNow(): number {
  Bun.gc(true);
  Bun.gc(true);
  return heapStats().heapSize;
}

/** Where a town's part of a seed's plan is kept in the repository's `.cache/plans`. */
const keptAt = (game: Game, seed: number, town: number): string =>
  join(PLANS, keptName(game, seed, partKey({ town }), codeMark()));

/**
 * What the plan of a seed's region holds with the parts of some of its towns in it: those of
 * `towns` that are kept on disk, or of every town that is where none are named. Nothing is worked
 * out: a town whose part is not kept is not counted, and `towns` says how many were.
 */
export function planHeld(game: Game, seed: number, towns?: readonly number[]): Held {
  const region = keptRegion(game, seed, undefined, false);
  const all = region.layout.towns.map((town) => town.id);
  const kept = (towns ?? all).filter((town) => existsSync(keptAt(game, seed, town)));
  const read = (town: number): ReturnType<typeof readTown> =>
    readTown(new Uint8Array(readFileSync(keptAt(game, seed, town))));
  const first = kept.map(read);
  const before = heldNow();
  for (const town of kept) region.layout.addTown(read(town));
  const bytes = heldNow() - before;
  if (first.length !== kept.length) throw new Error("The first reading is held until here.");
  const parts = region.layout.townParts;
  const cuts = parts.flatMap((part) => part.cuts);
  return {
    towns: kept.length,
    of: all.length,
    parcels: cuts.length,
    lanes: parts.reduce((sum, part) => sum + part.lanes.length, 0),
    bytes,
    outlines: cuts.reduce((sum, cut) => sum + cut.outline.bytes, 0),
  };
}

/** A megabyte, as the machine counts what a process holds. */
export const MB = 1_048_576;

/**
 * The most the whole plan of the world's seed may hold, every town's part in it, in megabytes: a
 * quarter more than it was measured to (22.5 MB: its outlines 5.9 MB as numbers and 7.7 MB as held,
 * its lanes 4.0 MB and their stretches laid on the land 5.1 MB, its parcels and how they are found
 * the rest). It was 219.7 MB while an outline was a byte a tile, 195 MB of it outlines.
 */
export const WHOLE_MOST_MB = 28;

/**
 * The most a town's part may hold for each of its parcels, in bytes, its lanes and all: a quarter
 * more than the whole plan's 4,050 (a town's is between 3,700 and 4,300). What the gate holds every
 * town's part that is kept to, where it does not keep them all.
 */
export const PARCEL_MOST_BYTES = 5200;

/** What a plan holds, as a test says it. */
export const heldSaid = (held: Held): string =>
  `the plan of ${held.towns} of ${held.of} towns holds ${(held.bytes / MB).toFixed(2)} MB: ${held.parcels} parcels (${Math.round(held.bytes / Math.max(1, held.parcels))} bytes each, lanes and all), their outlines ${(held.outlines / MB).toFixed(2)} MB of it`;

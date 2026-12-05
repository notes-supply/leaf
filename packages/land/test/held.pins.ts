import { expect, test } from "bun:test";
/**
 * What a region's plan holds in memory (`held.ts`), which is the dearest thing a world has: the
 * parts of the world's seed's towns, read and added as the world takes them in, held to so many
 * bytes a parcel; and, where every town's part is kept, the whole plan held to its bound.
 *
 * The gate keeps two towns' parts (the metropolis's and the first smaller town's, `tools/bake.ts`)
 * and works out no more: the other thirty-nine take over a minute whenever the region's code has
 * changed. So this holds whatever is kept to the bound for each parcel, and the whole plan to its
 * own wherever it is all there (after `bun run bake`, and on CI whenever the region's
 * code has not changed since the plan was last kept). The landing holds the whole plan always, and
 * works out what is missing (`seeds.landing.ts`).
 *
 * A file of its own, so that nothing else's leavings are in what the engine says it holds.
 */

import { STARTER } from "../src/index.ts";
import { heldSaid, MB, PARCEL_MOST_BYTES, planHeld, WHOLE_MOST_MB } from "./held.ts";

test("the plan of the world's seed holds at most 5,200 bytes a parcel, its lanes and all, and at most 28 MB with every town in it", () => {
  const held = planHeld(STARTER, 7);
  console.log(heldSaid(held));
  // The two the gate keeps, at the least: the metropolis's 427 parcels and the first smaller town's 156.
  expect(held.towns).toBeGreaterThanOrEqual(2);
  expect(held.parcels).toBeGreaterThan(500);
  expect(held.bytes / held.parcels).toBeLessThan(PARCEL_MOST_BYTES);
  // Its outlines alone, as numbers: a little over a kilobyte a parcel, where a byte a tile was 32 of them.
  expect(held.outlines / held.parcels).toBeLessThan(1400);
  if (held.towns === held.of) expect(held.bytes / MB).toBeLessThan(WHOLE_MOST_MB);
});

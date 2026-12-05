import { describe, expect, test } from "bun:test";

/**
 * The test region's land with nothing of its plan laid on it (seed 7): pinned to `LAND_VERSION` by a
 * hash, in every check. `land.pins.ts` pins the land with its plan's roads and towns on it, which
 * needs the plan's base and so runs in `bun run pins`; this needs only the seed, so a change to the
 * land fails `bun run verify`, a change to Leaf's hashes and noise (`packages/core/src/plane.ts`,
 * which the land is made of) too. The hash is worked out by `engines.ts`, which `tools/engines.ts`
 * runs in Chromium and Firefox as well.
 */
import { LAND_VERSION } from "../src/index.ts";
import { alone } from "./engines.ts";

/**
 * The hash of the land of seed 7 alone under each `LAND_VERSION`, a line for each: what the land is
 * made of, its waters, chunks over the country and tiles read alone. When the test fails, the land
 * has changed: give LAND_VERSION the next number and add the new hash here beside it, as in
 * `land.pins.ts`. A line is never edited once it has shipped.
 */
const ALONE: Readonly<Record<number, number>> = { 5: 3117384006 };

describe("the land alone", () => {
  test("is pinned to LAND_VERSION by the hash of what it is made of, its waters, its chunks and tiles read alone", async () => {
    const made = await alone();
    expect({ version: LAND_VERSION, made }).toEqual({ version: LAND_VERSION, made: ALONE[LAND_VERSION] ?? -1 });
  });
});

import { describe, expect, test } from "bun:test";

/**
 * The test region's land with nothing of its plan laid on it (seed 7): pinned to `LAND_VERSION` by a
 * hash, in every check. `land.pins.ts` pins the land with its plan's roads and towns on it, which
 * needs the plan's base and so runs in `bun run pins`; this needs only the seed, so a change to the
 * land fails `bun run verify`, a change to Leaf's hashes and noise (`packages/core/src/plane.ts`,
 * which the land is made of) too.
 */
import { Land, LAND_VERSION, STARTER } from "../src/index.ts";

/**
 * The hash of the land of seed 7 alone under each `LAND_VERSION`, a line for each: what the land is
 * made of, its waters, chunks over the country and tiles read alone. When the test fails, the land
 * has changed: give LAND_VERSION the next number and add the new hash here beside it, as in
 * `land.pins.ts`. A line is never edited once it has shipped.
 */
const ALONE: Readonly<Record<number, number>> = { 5: 3117384006 };

/** The chunks hashed: the middle, open country, woods, rivers, hills and the shore, by a spiral out from the middle (`land.pins.ts`'s). */
const SAMPLED = Array.from({ length: 48 }, (_, k) => {
  const far = 40 + k * 14;
  const turn = k * 2.4;
  return [1024 + Math.round(Math.cos(turn) * far), 1024 + Math.round(Math.sin(turn) * far)] as const;
});

describe("the land alone", () => {
  test("is pinned to LAND_VERSION by the hash of what it is made of, its waters, its chunks and tiles read alone", () => {
    const land = new Land(7, STARTER.land);
    const hash = new Bun.CryptoHasher("sha256");
    hash.update(JSON.stringify(STARTER.land));
    const { points, lakes, lakeOf } = land.waters;
    for (const line of [points.x, points.y, points.level, points.half, points.shallow, points.on, lakes])
      hash.update(new Float64Array(line));
    hash.update(new Int32Array(lakeOf));
    for (const [cx, cy] of SAMPLED) {
      hash.update(land.chunk(cx, cy));
      hash.update(land.more(cx, cy));
    }
    hash.update(
      new Uint8Array(Array.from({ length: 400 }, (_, k) => land.natural(4000 + k * 151, 6000 + ((k * 7919) % 52000)))),
    );
    const made = new DataView(hash.digest().buffer).getUint32(0);
    expect({ version: LAND_VERSION, made }).toEqual({ version: LAND_VERSION, made: ALONE[LAND_VERSION] ?? -1 });
  });
});

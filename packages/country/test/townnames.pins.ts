/**
 * The names of the country's own towns, as its plan places them (the seed's base, kept in the
 * repository's `.cache/plans`, worked out where it is not yet: about a minute): every one named,
 * Guild Town the capital, no two alike, and the same every time.
 */
import { describe, expect, test } from "bun:test";

import { keptRegion } from "@sequoia-leaf/land/cache";

import { CAPITAL_NAME, COUNTRY_SEED, STARTER, townNames } from "../src/index.ts";

describe("the country's towns' names", () => {
  const { towns } = keptRegion(STARTER, COUNTRY_SEED, undefined, false).layout;

  test("every town has one, Guild Town the capital's, no two alike", () => {
    const names = townNames(towns);
    expect(names.size).toBe(towns.length);
    expect(new Set([...names.values()].map((n) => n.toLowerCase())).size).toBe(towns.length);
    expect(names.get(0)).toBe(CAPITAL_NAME);
  });

  test("are the same every time, whatever order the towns come in", () => {
    expect(townNames(towns.toReversed())).toEqual(townNames(towns));
  });
});

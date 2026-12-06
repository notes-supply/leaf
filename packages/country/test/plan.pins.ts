import { describe, expect, test } from "bun:test";

import { keptRegion } from "@sequoia-leaf/land/cache";

import { COUNTRY_SEED, STARTER, TOWNS } from "../src/index.ts";

/** The seed's base, kept in the repository's `.cache/plans` (worked out where it is not yet: about a minute). */
describe("the country's seed", () => {
  test("has as many towns as the plan's names say, the capital first", () => {
    const { towns } = keptRegion(STARTER, COUNTRY_SEED, undefined, false).layout;
    expect(towns.length).toBe(TOWNS);
    expect(towns[0]?.kind).toBe("metropolis");
  });
});

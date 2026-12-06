/**
 * The towns' names, on the towns the land places for the country's seed (in about a second; the plan
 * places them again with its roads, and its own towns' names are pinned in `townnames.pins.ts`): every
 * town named, Guild Town the capital, no two alike, the same every time, and each saying what kind of
 * town it is.
 */
import { describe, expect, test } from "bun:test";

import { openRegion, placeTowns, STARTER, type Town } from "@sequoia-leaf/land";

import { COUNTRY_SEED } from "../src/plan.ts";
import { CAPITAL_NAME, townNames } from "../src/townnames.ts";

const TOWNS: readonly Town[] = openRegion(STARTER, COUNTRY_SEED, {
  base: (land) => ({ towns: placeTowns(land), roads: [] }),
  works: false,
}).layout.towns;

/** The places a kind's names end in. */
const ENDS: Readonly<Record<string, RegExp>> = {
  harbour: /(haven|mouth|port|wick|cove)$/,
  crossing: /(ford|bridge|bourne|brook|ferry)$/,
  "wood-edge": /(hurst|holt|wood|ley|shaw)$/,
  hills: /(fell|tor|ridge|crag|don)$/,
  open: /(ton|by|ham|field|worth|stead)$/,
};

describe("a town's name", () => {
  test("every town of the country's seed has one, Guild Town the capital's, no two alike", () => {
    const names = townNames(TOWNS);
    expect(TOWNS.length).toBeGreaterThan(30);
    expect(names.size).toBe(TOWNS.length);
    expect(new Set([...names.values()].map((n) => n.toLowerCase())).size).toBe(TOWNS.length);
    expect(names.get(0)).toBe(CAPITAL_NAME);
  });

  test("is the same every time, whatever order the towns come in", () => {
    expect(townNames(TOWNS.toReversed())).toEqual(townNames(TOWNS));
  });

  test("says what the town is, as one word", () => {
    const names = townNames(TOWNS);
    for (const t of TOWNS) {
      const name = names.get(t.id) ?? "";
      if (t.kind === "metropolis") continue;
      expect(name).toMatch(/^[A-Z][a-z]+$/);
      expect(name).toMatch(ENDS[t.kind] ?? /^$/);
    }
  });
});

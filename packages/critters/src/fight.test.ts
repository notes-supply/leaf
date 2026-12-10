import { describe, expect, test } from "bun:test";

import { below, mix, type Stream } from "@sequoia-leaf/core";
import { catalogAt } from "@sequoia-leaf/raid/content/catalog.ts";
import { eraAt } from "@sequoia-leaf/raid/content/releases.ts";

import { type Fighter, fightsOf } from "./fight.ts";
import { FERN, FIXTURES, T0 } from "./testkit.ts";

const fights = fightsOf(FIXTURES);
const some = (s: Stream, n: number, level: number): Fighter[] =>
  Array.from({ length: n }, () => ({ species: FIXTURES[below(s, FIXTURES.length)] ?? FERN, level }));

/** How often a party of six at `party`'s level wins against one to three wild critters at `wild`'s, over fixed dice. */
function wins(party: number, wild: number, fights$ = fights): number {
  let won = 0;
  const n = 150;
  for (let i = 0; i < n; i++) {
    const s = { rng: mix(2026, i) };
    const setup = fights$.setup(some(s, 6, party), some(s, 1 + below(s, 3), wild), mix(77, i), T0);
    if (fights$.fight(setup).result === "win") won++;
  }
  return won / n;
}

describe("a critter fight", () => {
  test("a level-40 party beats a level-30 place comfortably, and wins about half its fights at a level-40 place", () => {
    expect(wins(40, 30)).toBeGreaterThan(0.9);
    const even = wins(40, 40);
    expect(even).toBeGreaterThan(0.35);
    expect(even).toBeLessThan(0.65);
  });

  test("a critter fights by its species' numbers, and the raid's catalogue is left as it was", () => {
    const era = eraAt(T0);
    expect(fights.catalog(era).figures.emberkit?.name).toBe("Fern");
    expect(catalogAt(era).figures.emberkit?.name).toBe("Flint");
    const setup = fights.setup([{ species: FERN, level: 1 }], [{ species: FERN, level: 1 }], 5, T0);
    expect(fights.fight(setup).units.map((u) => u.maxHp)).toEqual([270, 270]);
  });
});

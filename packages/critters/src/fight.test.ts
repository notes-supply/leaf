import { describe, expect, test } from "bun:test";

import { catalogAt } from "@sequoia-leaf/raid/content/catalog.ts";
import { eraAt } from "@sequoia-leaf/raid/content/releases.ts";

import { fightsOf } from "./fight.ts";
import { FERN, FIXTURES, T0 } from "./testkit.ts";

const fights = fightsOf(FIXTURES);

// How often fights are won is the tool's to show (`tools/cost.ts`), on the game's species: it moves with every species.
describe("a critter fight", () => {
  test("a critter fights by its species' numbers, and the raid's catalogue is left as it was", () => {
    const era = eraAt(T0);
    expect(fights.catalog(era).figures.emberkit?.name).toBe("Fern");
    expect(catalogAt(era).figures.emberkit?.name).toBe("Flint");
    const setup = fights.setup([{ species: FERN, level: 1 }], [{ species: FERN, level: 1 }], 5, T0);
    expect(fights.fight(setup).units.find((u) => u.side === 0)?.maxHp).toBe(270);
  });
});

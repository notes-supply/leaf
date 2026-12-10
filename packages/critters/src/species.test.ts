import { describe, expect, test } from "bun:test";

import { speciesProblems } from "./check.ts";
import { SPECIES } from "./species.ts";
import { DIGGER, FERN, FIXTURES, PUFF } from "./testkit.ts";

describe("a table of species", () => {
  test("the game's holds together", () => {
    expect(speciesProblems(SPECIES)).toEqual([]);
  });

  test("the tests' holds together", () => {
    expect(speciesProblems(FIXTURES)).toEqual([]);
  });

  test("is told of two species moving as one figure, an ability naming other numbers than its figure's, and forms out of order", () => {
    const { starter: _, ...plain } = DIGGER;
    const broken = [
      FERN,
      { ...PUFF, moves: FERN.moves },
      {
        ...DIGGER,
        forms: [
          { name: "Digger", from: 1 },
          { name: "Delver", from: 1 },
        ],
      },
      { ...plain, id: "mole", moves: "moth" as const },
    ];
    expect(speciesProblems(broken)).toEqual([
      "fern: another species moves as emberkit",
      "puff: another species moves as emberkit",
      "puff: its ability names lasts shield; emberkit's names damage",
      "digger: its forms are not in level order",
      "mole: its ability names damage; moth's names damage dust lasts",
    ]);
  });
});

import { describe, test } from "bun:test";
/**
 * A river begins as a brook: from its source about 2 tiles wide and shallow enough to wade, widening
 * along its first link to the width it has further on; a lake's outflow and a join begin at their
 * full width as before. Held on seed 7, reading the finished rivers and the land as drawn; the same
 * test on four more seeds is held at the landing (`seeds.landing.ts`).
 */

import { Land, STARTER } from "../src/index.ts";
import { brooksHold } from "./seeded.ts";

const game = STARTER;

describe("a river's source", () => {
  test("seed 7: every river's first 40 tiles from its source are shallows, joined across or down, and its first link widens", () =>
    brooksHold(new Land(7, game.land)));
});

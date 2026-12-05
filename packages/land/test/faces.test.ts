import { describe, expect, test } from "bun:test";
/**
 * Rock faces: a rock face is a run of at least six tiles, never a single stump, on the high ground of
 * seed 7; and a river's own bank never makes one, at the ford the review pictured on seed 7, whose
 * left bank stood in single stumps of rock face. Held at the landing (`seeds.landing.ts`): the first
 * on seeds 1 and 20 too, and the second beside every river of seed 7.
 */

import { Land, STARTER } from "../src/index.ts";
import { facesHold } from "./seeded.ts";

const game = STARTER;
/** Seed 7's land, opened once: both tests read it. */
const land = new Land(7, game.land);

describe("rock faces", () => {
  test("seed 7: on its highest ground every rock face is a run of six tiles or more", () => facesHold(land));

  test("the ford the review pictured on seed 7, at 34410, 37638: no rock face stands on its banks", () => {
    let faces = 0;
    for (let y = 37638 - 40; y < 37638 + 40; y++)
      for (let x = 34410 - 60; x < 34410 + 60; x++) if (land.at(x, y) === land.parts.face) faces++;
    expect(faces).toBe(0);
  });
});

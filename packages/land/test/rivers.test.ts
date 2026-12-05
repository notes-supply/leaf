import { describe, expect, test } from "bun:test";
/**
 * The rivers as they are drawn, on seed 0: no river crosses itself or another but where they
 * join, and no channel touches another's but there; walking down a river tile by tile, the water's
 * level and its bed never rise; and every mouth ends in water that is there (the sea, a lake's own
 * water, or the river it joins). These read the finished rivers (the drawn lines and the tiles), not
 * the grid they were drawn from. A whole country's rivers are walked for it, so the same test on
 * four more seeds, and on the four where mouths went wrong, is held at the landing (`seeds.landing.ts`).
 */

import { Land, MORE, STARTER } from "../src/index.ts";
import { bySeed } from "./regions.ts";
import { riversAsDrawn } from "./seeded.ts";

const game = STARTER;
/** The land of each seed, opened once: seed 0 is read by both tests. */
const landOf = bySeed([0, 17], (seed) => new Land(seed, game.land));

describe("the rivers as drawn", () => {
  test("seed 0: none crosses, none rises, and every mouth is in water", () => riversAsDrawn(landOf(0)));

  test("the review's dry mouths end in a lake's own water: seed 0 at 23765, 34244 and seed 17 at 49876, 35783", () => {
    for (const [seed, x, y] of [
      [0, 23765, 34244],
      [17, 49876, 35783],
    ] as const) {
      const land = landOf(seed);
      const p = land.waters.points;
      // The reach whose mouth was there, as the plan drew it: the one ending nearest.
      const reach = land.waters.reaches.reduce((best, r) =>
        Math.hypot((p.x[r.end - 1] ?? 0) - x, (p.y[r.end - 1] ?? 0) - y) <
        Math.hypot((p.x[best.end - 1] ?? 0) - x, (p.y[best.end - 1] ?? 0) - y)
          ? r
          : best,
      );
      const end = reach.end - 1;
      const one = { ground: 0, more: new Uint8Array(MORE.bytes) };
      land.read(Math.round(p.x[end] ?? 0), Math.round(p.y[end] ?? 0), one);
      expect(one.ground).toBe(land.parts.water);
      expect((one.more[MORE.kind] ?? 0) & MORE.water.river).toBe(0);
    }
  });
});

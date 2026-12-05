import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * A kept part is read under any game whose plan's mark is the same (`cache.test.ts` holds that the
 * mark is), and nothing is worked out again: the test region's base and its metropolis's part, kept
 * by `bun tools/bake.ts tested`.
 */
import { codeMark, kept, keptName, keptRegion, PLANS } from "../src/cache.ts";
import { gameOf, STARTER } from "../src/game.ts";
import { BUILDABLE, groundNumber } from "../src/starter.ts";

/** What makes a part where a test holds that it is read: it fails the test. */
const never = (): never => {
  throw new Error("a kept part was worked out again");
};

test("what is kept is read under a game of the same plan's mark, and nothing is worked out", () => {
  const game = STARTER;
  // Wood takes no building: what a home needs leaves wood out of its open ground either way (`needsOf`).
  const buildable = BUILDABLE.slice();
  buildable[groundNumber("trees")] = 0;
  const other = gameOf(game.land, buildable);
  const code = codeMark();
  const names = [keptName(other, 7, "base", code), keptName(other, 7, "town-0", code)];
  // The base and the part the gate keeps for this build are read under the other: neither is worked out.
  for (const name of names) expect(kept(PLANS, name, never)).toEqual(new Uint8Array(readFileSync(join(PLANS, name))));
  const began = performance.now();
  expect(keptRegion(other, 7, undefined, false).layout.towns).toEqual(
    keptRegion(game, 7, undefined, false).layout.towns,
  );
  // Working the base out takes half a minute; reading it, and the waters under it twice, a fraction of a second.
  expect(performance.now() - began).toBeLessThan(5000);
});

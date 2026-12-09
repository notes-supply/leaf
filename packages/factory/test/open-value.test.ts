import { describe, expect, test } from "bun:test";

import { YARDS } from "../review/golden.ts";
import { withDocks } from "../src/docks.ts";
import * as F from "../src/index.ts";

/** All a value of what is open holds, to be compared later: a typed array cannot be frozen, so it is copied. */
const held = (open: F.Open): string =>
  JSON.stringify({ ...open, done: [...open.done], kinds: [...open.kinds], recipes: [...open.recipes] });

describe("what is open is a value, never changed in place", () => {
  test("no value of what is open a golden yard held is changed while it runs", () => {
    for (const [name, make] of YARDS) {
      const y = make();
      const seen = new Map<F.Open, string>();
      for (let k = 0; k < 1500; k++) {
        if (!seen.has(y.open)) seen.set(y.open, held(y.open));
        F.step(y);
      }
      for (const [open, was] of seen) expect(held(open), name).toBe(was);
    }
  });

  test("the docks open with a new value, the one they came to left as it was", () => {
    const open = F.openOf([]);
    const was = held(open);
    const docked = withDocks(open, 1);
    expect(held(open)).toBe(was);
    expect(docked).not.toBe(open);
    expect([docked.kinds[F.LOADING], docked.kinds[F.CARTDOCK]]).toEqual([1, 1]);
    expect(withDocks(open, 0)).toBe(open);
  });

  test("the recipes a machine may make are worked out for each value, never one before it", () => {
    const y = F.create({ land: F.LAND, tier: 4, seed: 1 });
    const before = y.open;
    const makers = F.ALL_KINDS.filter((k) => F.recipesFor(before, k).length > 0);
    const kinds = Uint8Array.from(before.kinds);
    const recipes = Uint8Array.from(before.recipes, () => 0);
    const after: F.Open = { ...before, kinds, recipes };
    for (const k of makers) expect(F.recipesFor(after, k).length).toBeLessThanOrEqual(F.recipesFor(before, k).length);
    expect(makers.some((k) => F.recipesFor(after, k).length < F.recipesFor(before, k).length)).toBe(true);
  });
});

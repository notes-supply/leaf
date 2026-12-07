/**
 * Your running yard's land far out (`map/country.ts`, `ownLand`) lies where that yard lies: your
 * home's site, or the outpost of yours you build in (`yours.ts`), as `origin.ts` says, never your
 * home's site whichever runs.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { runAt } from "../origin.ts";
import { runningCorner } from "./country.ts";

afterEach(() => runAt({ x: 0, y: 0 }));

describe("your running yard's land far out", () => {
  test("lies where the yard that runs lies: an outpost come to run, at its own site's corner", () => {
    runAt({ x: 32_000 * 16, y: 32_400 * 16 });
    expect(runningCorner()).toEqual({ x: 32_000, y: 32_400 });
    // Another of your yards runs: its corner, 2,064 tiles east and 4,928 north.
    runAt({ x: 34_064 * 16, y: 27_472 * 16 });
    expect(runningCorner()).toEqual({ x: 34_064, y: 27_472 });
  });
});

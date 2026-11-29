/** A gatherer's hat says its grade: each grade its own colour, none of them Pipwick's. */

import { describe, expect, test } from "bun:test";

import { gathererHat, PIPWICK_HAT } from "./art/hats.ts";

describe("a gatherer's hat", () => {
  test("each gatherer grade has a hat of its own, and none is Pipwick's", () => {
    const hats = [1, 2, 3, 4].map((g) => gathererHat(g));
    expect(new Set(hats).size).toBe(4);
    expect(hats).not.toContain(PIPWICK_HAT);
  });
});

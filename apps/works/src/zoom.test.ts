import { describe, expect, test } from "bun:test";

import { SIZE } from "@sequoia-leaf/world";

import { countryRests, mapFar } from "./zoom.ts";

describe("the country's one ladder", () => {
  const far = mapFar(1600, 940);
  const rests = countryRests(far, 8);

  test("close in, no rest is more than a quarter from the next, from the closest out to a screen pixel a yard's", () => {
    const near = rests.filter((z) => z >= 1);
    for (let i = 1; i < near.length; i++)
      expect(((near[i] ?? 0) - (near[i - 1] ?? 0)) / (near[i] ?? 1)).toBeLessThanOrEqual(0.25);
    expect(near.at(-1)).toBe(8);
  });

  test("further out a rest at each power of two and three quarters of it, from the plan's 8 to the whole country", () => {
    expect(far.slice(0, 7)).toEqual([8, 6, 4, 3, 2, 1.5, 1]);
    expect(far.at(-1)).toBe(940 / SIZE);
    expect(rests[0]).toBe(940 / SIZE / 16);
    for (let i = 1; i < rests.length; i++) expect(rests[i] ?? 0).toBeGreaterThan(rests[i - 1] ?? 0);
  });
});

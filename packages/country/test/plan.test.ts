import { describe, expect, test } from "bun:test";

import { STARTER as LAND_STARTER } from "@sequoia-leaf/land";

import { BASE, isPart, MAPS, OPEN_TOWNS, partPath, PARTS, STARTER, STRETCHES, TOWNS, WATERS } from "../src/index.ts";

describe("the country's plan", () => {
  test("names every part once: the waters, the base, three maps, each town, the 256 pieces of land kept round the capital and each of 256 stretches", () => {
    expect(PARTS.length).toBe(5 + TOWNS + 256 + 256);
    expect(new Set(PARTS).size).toBe(PARTS.length);
    expect(PARTS.slice(0, 5)).toEqual([WATERS, BASE, ...MAPS]);
    expect(MAPS).toEqual(["map-region", "map-town", "map-country"]);
    expect(STRETCHES).toBe(16);
    expect(PARTS).toContain("town-0");
    expect(PARTS).toContain(`town-${TOWNS - 1}`);
    expect(PARTS).toContain("stretch-15-15");
    expect(PARTS).toContain("land-0");
    expect(PARTS).toContain("land-255");
  });

  test("knows a name of its plan from any other", () => {
    for (const part of PARTS) expect(isPart(part)).toBe(true);
    for (const other of [
      `town-${TOWNS}`,
      "stretch-16-0",
      "stretch-0",
      "town-01",
      "map-x",
      "",
      "base/",
      "land-256",
      "land-1-2",
    ])
      expect(isPart(other)).toBe(false);
  });

  test("opens only towns of its plan, the capital first", () => {
    expect(OPEN_TOWNS[0]).toBe(0);
    expect(OPEN_TOWNS.every((town) => Number.isInteger(town) && town >= 0 && town < TOWNS)).toBe(true);
  });

  test("is fetched from under the plan's mark and the seed", () => {
    expect(STARTER).toBe(LAND_STARTER);
    expect(partPath("town-3")).toBe(`/plan/${STARTER.planMark}/14/town-3`);
    expect(partPath("base", 5, 7)).toBe("/plan/5/7/base");
  });
});

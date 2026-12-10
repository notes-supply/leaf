import { expect, test } from "bun:test";

import { firstRegion } from "@sequoia-leaf/world/regions";

import { PLACES } from "./places.ts";

const WORLD = firstRegion(await Bun.file(new URL("../../world/data/world.json", import.meta.url)).text());

test("each of the eight places lies by a town of the world's first region, named as the world names it", () => {
  expect(PLACES).toHaveLength(8);
  expect(new Set(PLACES.map((p) => p.id)).size).toBe(PLACES.length);
  for (const p of PLACES) {
    const town = WORLD.towns.find((t) => t.id === p.town);
    expect(town).toBeDefined();
    expect(p.name.endsWith(town?.name ?? "?")).toBe(true);
  }
});

test("places run from level 1 to level 30", () => {
  const levels = PLACES.map((p) => p.level);
  expect(Math.min(...levels)).toBe(1);
  expect(Math.max(...levels)).toBe(30);
});

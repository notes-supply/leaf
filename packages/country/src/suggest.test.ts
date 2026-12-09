import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { readWorld, type Site } from "@sequoia-leaf/world";

import { fits, suggestedHome, yardNeeds } from "./site.ts";

const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
const homes = world.sites.filter((s) => s.kind === "home");
const capital = world.towns.find((t) => t.kind === "capital") ?? world.towns[0];
const [cx, cy] = [
  (capital?.square.x ?? 0) + (capital?.square.w ?? 0) / 2,
  (capital?.square.y ?? 0) + (capital?.square.h ?? 0) / 2,
];
const far = (s: Site): number => Math.hypot(s.x + s.w / 2 - cx, s.y + s.h / 2 - cy);
const area = (s: Site): number => s.yard.w * s.yard.h;
const NONE_TAKEN = (): boolean => false;

describe("the home suggested for a yard (`suggestedHome`)", () => {
  it("for a small yard: the smallest box that holds it, the nearest of those, though a bigger site lies nearer", () => {
    const need = yardNeeds(null);
    const smallest = Math.min(...homes.filter((s) => fits(s, need)).map(area));
    const first = suggestedHome(world, need, NONE_TAKEN) ?? expect.unreachable("a home");
    expect(area(first)).toBe(smallest);
    for (const s of homes.filter((h) => area(h) === smallest)) expect(far(first)).toBeLessThanOrEqual(far(s));
    // The next one, the first taken: still the smallest box, though today a bigger site lies nearer the square.
    const next = suggestedHome(world, need, (s) => s === first) ?? expect.unreachable("another");
    expect(area(next)).toBe(smallest);
    expect(homes.some((s) => s !== first && area(s) > smallest && far(s) < far(next))).toBe(true);
  });

  it("for a large yard: the nearest of the sites that hold it, and none once those are all taken", () => {
    const need = { w: 120, h: 92 };
    const fitting = homes.filter((s) => fits(s, need));
    const got = suggestedHome(world, need, NONE_TAKEN) ?? expect.unreachable("a home");
    expect(fits(got, need)).toBe(true);
    for (const s of fitting) expect(far(got)).toBeLessThanOrEqual(far(s));
    expect(suggestedHome(world, need, (s) => fitting.includes(s))).toBeUndefined();
  });

  it("a small yard takes a big site only once every smaller one that holds it is taken", () => {
    const need = yardNeeds(null);
    const smallest = Math.min(...homes.map(area));
    const got = suggestedHome(world, need, (s) => area(s) === smallest) ?? expect.unreachable("a home");
    expect(area(got)).toBeGreaterThan(smallest);
  });
});

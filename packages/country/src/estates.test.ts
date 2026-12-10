import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { BELT, create, LAND, place } from "@sequoia-leaf/factory";
import { ESTATE_YARD, readWorld } from "@sequoia-leaf/world";

import { fits, yardNeeds } from "./site.ts";

const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);

/** A yard made before the world that owns every guild plot and has built in its four corners: the most it can need. */
function cornerToCorner() {
  const y = create({ land: LAND, seed: 0 });
  for (const p of LAND.plots) if (!y.plots.includes(p.plot)) y.plots.push(p.plot);
  for (const [x, z] of [
    [0, 0],
    [LAND.w - 1, 0],
    [0, LAND.h - 1],
    [LAND.w - 1, LAND.h - 1],
  ] as const)
    place(y, z * LAND.w + x, BELT, 0);
  return y;
}

describe("estates: no yard is too big for the world", () => {
  it("a yard built from corner to corner of the guild land needs no more than an estate's yard box", () => {
    const need = yardNeeds(cornerToCorner());
    expect(need.w <= ESTATE_YARD.w && need.h <= ESTATE_YARD.h).toBe(true);
  });

  it("are 12 or more home sites that hold the largest yard, at least one near each town", () => {
    const need = yardNeeds(cornerToCorner());
    const estates = world.sites.filter((s) => s.kind === "home" && fits(s, need));
    expect(estates.length).toBeGreaterThanOrEqual(12);
    for (const t of world.towns) {
      const [x, y] = [t.square.x + t.square.w / 2, t.square.y + t.square.h / 2];
      const near = estates.filter(
        (s) => s.town === t.id && Math.hypot(s.yard.x + s.yard.w / 2 - x, s.yard.y + s.yard.h / 2 - y) <= 1300,
      );
      expect([t.name, near.length > 0]).toEqual([t.name, true]);
    }
  });
});

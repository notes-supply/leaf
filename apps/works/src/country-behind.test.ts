import { describe, expect, test } from "bun:test";

import { readWorld, type Site } from "@sequoia-leaf/world";

import { signpostAt } from "./country-behind.ts";

const world = readWorld(await Bun.file(new URL("../../../packages/world/data/world.json", import.meta.url)).text());
const sideOf = (s: Site): "n" | "s" | "w" | "e" =>
  s.gate.y === s.y ? "n" : s.gate.y === s.y + s.h ? "s" : s.gate.x === s.x ? "w" : "e";

describe("a site's signpost", () => {
  test("every site's gate is on one of its sides", () => {
    for (const s of world.sites)
      expect(s.gate.x === s.x || s.gate.x === s.x + s.w || s.gate.y === s.y || s.gate.y === s.y + s.h).toBe(true);
  });

  test("on a north or south side it stands by the gate, its board clear of the spur (a tile each side of the gate)", () => {
    for (const s of world.sites.filter((x) => sideOf(x) === "n" || sideOf(x) === "s")) {
      const at = signpostAt(s, 4);
      expect(at.x - 4).toBeGreaterThan(s.gate.x + 1);
      expect(at.x - 4).toBeLessThan(s.gate.x + 2);
      expect(Math.abs(at.y - s.gate.y)).toBeLessThanOrEqual(1);
    }
  });

  test("on a west or east side it stands inside the fence by the gate, its board over the plot, not the lane", () => {
    for (const s of world.sites.filter((x) => sideOf(x) === "w" || sideOf(x) === "e")) {
      const at = signpostAt(s, 4);
      expect(at.x - 4).toBeGreaterThanOrEqual(s.x);
      expect(at.x + 4).toBeLessThanOrEqual(s.x + s.w);
      expect(s.gate.y - at.y).toBeGreaterThan(1);
      expect(s.gate.y - at.y).toBeLessThan(2);
    }
  });
});

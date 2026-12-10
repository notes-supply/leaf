import { describe, expect, test } from "bun:test";

import { readWorld } from "@sequoia-leaf/world";

import { countryOn, joined, signpostAt, yardOnCountry, yardSited } from "./country-behind.ts";

const world = readWorld(await Bun.file(new URL("../../../packages/world/data/world.json", import.meta.url)).text());

describe("a site's signpost", () => {
  test("stands within two tiles of the gate the world publishes, on the side it faces", () => {
    for (const s of world.sites) {
      const at = signpostAt(s, 0);
      expect(Math.hypot(at.x - s.gate.x, at.y - s.gate.y)).toBeLessThan(2);
      if (s.faces === "n") expect(at.y).toBeLessThanOrEqual(s.gate.y);
      if (s.faces === "s") expect(at.y).toBeGreaterThan(s.gate.y);
    }
  });

  test("on a north or south side it stands by the gate, its board clear of the spur (a tile each side of the gate)", () => {
    for (const s of world.sites.filter((x) => x.faces === "n" || x.faces === "s")) {
      const at = signpostAt(s, 4);
      expect(at.x - 4).toBeGreaterThan(s.gate.x + 1);
      expect(at.x - 4).toBeLessThan(s.gate.x + 2);
      expect(Math.abs(at.y - s.gate.y)).toBeLessThanOrEqual(1);
    }
  });

  test("on a west or east side it stands inside the fence by the gate, its board over the plot, not the lane", () => {
    for (const s of world.sites.filter((x) => x.faces === "w" || x.faces === "e")) {
      const at = signpostAt(s, 4);
      // Over the plot, not the lane: on the far side of the gate from where the lane comes in.
      if (s.faces === "w") expect(at.x - 4).toBeGreaterThan(s.gate.x);
      else expect(at.x + 4).toBeLessThan(s.gate.x);
      expect(s.gate.y - at.y).toBeGreaterThan(1);
      expect(s.gate.y - at.y).toBeLessThan(2);
    }
  });
});

describe("a yard on its site", () => {
  test("draws the forest's floor, not its land alone, while no country is drawn under it: a 2D painter, or a country not ready", () => {
    countryOn(new URLSearchParams("country"));
    joined.home = () => true;
    expect(yardSited()).toBe(true);
    // No card has laid the country: the page picks `art.ground`, so its ground not cleared never shows nothing.
    expect(yardOnCountry()).toBe(false);
  });
});

import { describe, expect, test } from "bun:test";

import { readWorld } from "@sequoia-leaf/world";

import { countryFor, entranceView, gateView, signpostAt, yardOnCountry } from "./country-behind.ts";

const world = readWorld(await Bun.file(new URL("../../../packages/world/data/world.json", import.meta.url)).text());

test("following a gate leaves room for its whole sign beside the open site card", () => {
  for (const [w, h, tile, dpr] of [
    [1130, 708, 16, 1],
    [326, 268, 4, 2],
    [298, 244, 4, 2],
    [541, 406, 8, 1],
  ] as const) {
    for (const s of world.sites) {
      const by =
        tile >= 16 / dpr
          ? Math.ceil((Math.round(1.5 * dpr) * 16) / (tile * dpr)) / 16
          : Math.round(1.5 * dpr) / (tile * dpr);
      const sign = { width: 106, height: 38 };
      const { x, y } = entranceView(s, { w: 56, h: 44 }, sign, { w, h }, tile, dpr);
      const at = signpostAt(s, (sign.width / 2) * by);
      const dx = (at.x - x) * tile + w / 2;
      const dy = (at.y - y) * tile + h / 2;
      const half = (tile * by * sign.width) / 2;
      expect(Math.min(dx - half, w - dx - half, dy - sign.height * by * tile, h - dy)).toBeGreaterThanOrEqual(3);
      expect(Math.max((2 * Math.abs(s.gate.x - x) * tile) / w, (2 * Math.abs(s.gate.y - y) * tile) / h)).toBeLessThan(
        1,
      );
    }
  }
});

test("parking outside the fence leaves both the gate name and the traveller in view", () => {
  for (const s of world.sites) {
    const at = signpostAt(s, 35 / 16);
    const x = s.gate.x * 16 + (s.faces === "e" ? 26 : s.faces === "w" ? -26 : 0);
    const y = s.gate.y * 16 + (s.faces === "s" ? 26 : s.faces === "n" ? -26 : 0);
    const box = [at.x * 16 - 35, at.y * 16 - 25, 70, 25] as const;
    const focus = { x, y: y - 44 };
    const half = { w: 82, h: 110 };
    const mid = gateView(focus, { x, y }, box, half, 4, 0);
    expect(box[0] - mid.x + half.w).toBeGreaterThanOrEqual(3.9);
    expect(mid.x + half.w - box[0] - box[2]).toBeGreaterThanOrEqual(3.9);
    expect(Math.abs(x - mid.x)).toBeLessThan(half.w - 16);
    expect(Math.abs(y - mid.y)).toBeLessThan(half.h - 16);
    expect(gateView(focus, { x, y }, box, half, 4, 100)).toEqual(focus);
  }
});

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

describe("the page is the world", () => {
  test("with the world open, wherever the painter can draw it: one view, no switch", () => {
    expect(countryFor({ open: true, drawable: true, choosing: false })).toBe(true);
  });

  test("with the world shut, no yard is in it", () => {
    expect(countryFor({ open: false, drawable: true, choosing: false })).toBe(false);
  });
});

describe("a yard on its site", () => {
  test("draws the forest's floor, not its land alone, while no country is drawn under it: one not ready, or not made", () => {
    // No card has laid the country: the page picks `art.ground`, so its ground not cleared never shows nothing.
    expect(yardOnCountry({ id: "land-1" })).toBe(false);
    expect(yardOnCountry({})).toBe(false);
  });
});

/**
 * Sites' names on a town made by hand: unique among a group, the same every time, made from what a
 * site is (water by it, wood over it, a larger site further out) and where it lies, and never a guild
 * plot's name.
 */
import { describe, expect, test } from "bun:test";

import { LAND } from "@sequoia-leaf/factory";
import { mapGrounds, type MapShape, type Parcel, STARTER } from "@sequoia-leaf/land";

import { SEED } from "../src/ground.ts";
import { siteNames } from "../src/sitenames.ts";

/** A site of a box, its cut in the middle. */
function site(n: number, x: number, y: number, w: number, h: number, kind: Parcel["kind"] = "home"): Parcel {
  const cut = { x: x + w / 2, y: y + h / 2 };
  return { n, kind, town: kind === "home" ? 0 : -1, x, y, w, h, cut, gate: null, way: [], area: w * h, hash: 0 };
}

/** A texel's part for a ground, as the far map writes it. */
const partOf = (ground: number): number => mapGrounds(STARTER.land.parts).indexOf(ground);

/**
 * A map 16 tiles a texel over 1,024 by 1,024 tiles of grass: wood over the box (0..160, 0..160) and
 * a river along the column of texels 20 and 21.
 */
function map(): { texels: Uint8Array; shape: MapShape } {
  const side = 64;
  const texels = new Uint8Array(side * side).fill(partOf(SEED.grass));
  for (let j = 0; j < 10; j++) for (let i = 0; i < 10; i++) texels[j * side + i] = partOf(SEED.trees);
  for (let j = 0; j < side; j++) for (const i of [20, 21]) texels[j * side + i] = partOf(SEED.water);
  return { texels, shape: { side, tiles: 16, x0: 0, y0: 0 } };
}

const SQUARE = { x: 512, y: 512 };
/** A wood, a site by the river, and a grid of open sites far from both. */
const WOOD = site(1, 0, 0, 160, 160);
const RIVER = site(2, 240, 400, 80, 80);
const OPEN = Array.from({ length: 60 }, (_, k) =>
  site(100 + k, 480 + (k % 8) * 64, 560 + Math.floor(k / 8) * 56, 60, 50),
);
const HOMES = [WOOD, RIVER, ...OPEN];

describe("a site's name", () => {
  test("is unique among its group, and the same every time", () => {
    const names = siteNames(HOMES, SQUARE, map());
    expect(new Set(names.values()).size).toBe(HOMES.length);
    expect(siteNames(HOMES.toReversed(), SQUARE, map())).toEqual(names);
  });

  test("says what the site is: a wood, water by it, or a larger site further out", () => {
    const names = siteNames(HOMES, SQUARE, map());
    expect(names.get(WOOD.n)).toMatch(/ (Wood|Copse|Grove|Holt|Spinney|Shaw|Hurst|Thicket)$/);
    expect(names.get(RIVER.n)).toMatch(/ (Bank|Ford|Reach|Bend|Pool|Mere|Water|Brook)$/);
    const larger = siteNames([site(9, 600, 900, 300, 100, "second")], SQUARE, map());
    expect(larger.get(9)).toMatch(
      / (Grange|Farm|Steading|Holding|Fields|Downs|Moor|Heath|Hall|Park|Wold|Fell|Vale|Chase)$/,
    );
  });

  test("is two words, never a number, and never a guild plot's name", () => {
    const guild = new Set(LAND.plots.map((p) => p.name));
    for (const name of siteNames(HOMES, SQUARE, map()).values()) {
      expect(name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
      expect(guild.has(name)).toBe(false);
    }
  });
});

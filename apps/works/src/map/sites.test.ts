/**
 * Sites far out drawn from their own land (`map/sites.ts`): a site's tiles are its land's (its stream,
 * its redwoods, its plots) at the land's own pixels and in the sketch, never the country's under it;
 * your own site's map comes before a town's; a map that says the same again draws nothing again.
 */
import { describe, expect, test } from "bun:test";

import { SITE, townSiteMap } from "@sequoia-leaf/country";
import { bareLand } from "@sequoia-leaf/factory/test/land.ts";

import { testCountry } from "../../test/country.ts";
import { type BlockLand, blockPixels, blockTiles } from "./blockpaint.ts";
import { LineIndex, linesOf, onSquare, squareBox } from "./lines.ts";
import { COLOURS as C } from "./looks.ts";
import { FarSites, OWN, SitedLand, sitedStands, stillMapName, StillMaps, townMapName } from "./sites.ts";
import { SKETCH_BLOCK, sketchPixels } from "./sketch.ts";
import { standsIn } from "./stands.ts";

const { land, layout } = testCountry();
const lines = new LineIndex(() => linesOf(layout.roads, []));
const stands = (x: number, y: number, w: number, h: number) => standsIn(land, layout, x, y, w, h);

/** A site of 32 by 32 tiles on open ground away from the capital: its left half its stream, its right half redwoods. */
const SITE_AT = { x: 33_024, y: 32_512, w: 32, h: 32 };
const codes = Uint8Array.from({ length: 32 * 32 }, (_, k) => (k % 32 < 16 ? SITE.water : SITE.redwood));

describe("a site far out", () => {
  test("is its wild plots thick with undergrowth as the near view lays them, not the wood's bare floor", () => {
    const sites = new FarSites();
    const wild = Uint8Array.from({ length: 32 * 32 }, () => SITE.wild);
    sites.set(townMapName(0), townSiteMap([{ ...SITE_AT, codes: wild }]));
    const sited: BlockLand = {
      land: new SitedLand(land, sites),
      square: onSquare(layout.towns.map(squareBox)),
      stands: sitedStands(stands, sites),
      ways: (box) => lines.near(box),
    };
    const green = new Set([C.crown, C.canopy, C.crownLit]);
    for (const k of [6, 4, 2]) {
      const side = blockTiles(k);
      const [bx, by] = [Math.floor(SITE_AT.x / side) * side, Math.floor(SITE_AT.y / side) * side];
      const px = blockPixels(sited, bx, by, k);
      const seen = { green: 0, floor: 0, all: 0 };
      for (let ty = SITE_AT.y; ty < SITE_AT.y + 32; ty++)
        for (let tx = SITE_AT.x; tx < SITE_AT.x + 32; tx++)
          for (let v = 0; v < k; v++)
            for (let u = 0; u < k; u++) {
              const c = px[((ty - by) * k + v) * side * k + (tx - bx) * k + u] ?? 0;
              seen.all++;
              if (green.has(c)) seen.green++;
              if (c === C.under) seen.floor++;
            }
      // Most of it the undergrowth's green, as near; the floor shows between the bushes, on about a third as near.
      expect(seen.green / seen.all).toBeGreaterThan(0.55);
      expect(seen.floor / seen.all).toBeLessThan(0.42);
    }
  }, 60_000);

  test("is drawn from its own land at the land's own pixels and in the sketch, not the country's under it", () => {
    const sites = new FarSites();
    expect(sites.set(townMapName(0), townSiteMap([{ ...SITE_AT, codes }]))).toEqual({
      x0: SITE_AT.x,
      y0: SITE_AT.y,
      x1: SITE_AT.x + 32,
      y1: SITE_AT.y + 32,
    });
    const plain: BlockLand = {
      land,
      square: onSquare(layout.towns.map(squareBox)),
      stands,
      ways: (box) => lines.near(box),
    };
    const sited: BlockLand = { ...plain, land: new SitedLand(land, sites), stands: sitedStands(stands, sites) };
    for (const k of [4, 1]) {
      const side = blockTiles(k);
      const [bx, by] = [Math.floor(SITE_AT.x / side) * side, Math.floor(SITE_AT.y / side) * side];
      const px = blockPixels(sited, bx, by, k);
      const at = (tx: number, ty: number): number =>
        px[((ty - by) * k + (k >> 1)) * side * k + (tx - bx) * k + (k >> 1)] ?? 0;
      // The stream's middle is deep water; the redwoods' are a wood's (its crowns or its floor).
      expect(at(SITE_AT.x + 8, SITE_AT.y + 16)).toBe(C.deep);
      const wood = [C.crown, C.crownLit, C.crownTop, C.canopy, C.under];
      expect(wood).toContain(at(SITE_AT.x + 24, SITE_AT.y + 16));
      // The country's own ground there is neither.
      expect(blockPixels(plain, bx, by, k)).not.toEqual(px);
    }
    const g = 2;
    const span = SKETCH_BLOCK * g;
    const [sx, sy] = [Math.floor(SITE_AT.x / span) * span, Math.floor(SITE_AT.y / span) * span];
    const sketch = sketchPixels(land, layout, sx, sy, g, sites);
    const texel = (tx: number, ty: number): number =>
      sketch[Math.floor((ty - sy) / g) * SKETCH_BLOCK + Math.floor((tx - sx) / g)] ?? 0;
    expect(texel(SITE_AT.x + 8, SITE_AT.y + 16)).not.toBe(texel(SITE_AT.x + 24, SITE_AT.y + 16));
    expect(sketchPixels(land, layout, sx, sy, g, sites)).not.toEqual(sketchPixels(land, layout, sx, sy, g));
  }, 60_000);

  test("is your own first, and a map that says the same again draws nothing again", () => {
    const sites = new FarSites();
    const bytes = townSiteMap([{ ...SITE_AT, codes }]);
    sites.set(townMapName(0), bytes);
    expect(sites.set(townMapName(0), bytes)).toBeNull();
    const own = Uint8Array.from({ length: 32 * 32 }, () => SITE.cleared);
    sites.set(OWN, townSiteMap([{ ...SITE_AT, codes: own }]));
    expect(sites.codeAt(SITE_AT.x + 8, SITE_AT.y + 8)).toBe(SITE.cleared);
    expect(sites.codeAt(SITE_AT.x - 8, SITE_AT.y - 8)).toBe(SITE.country);
    expect(sites.set("sitemap-0", new Uint8Array(3))).toBeNull();
  });

  test("is a neighbour's yard held still before its town's map: its plots as it cleared them, not the clearing a new yard would own", () => {
    const sites = new FarSites();
    const town = Uint8Array.from({ length: 32 * 32 }, () => SITE.wild);
    const still = Uint8Array.from({ length: 32 * 32 }, (_, k) => (k < 512 ? SITE.cleared : SITE.wild));
    sites.set(townMapName(0), townSiteMap([{ ...SITE_AT, codes: town }]));
    sites.set(stillMapName(SITE_AT.x, SITE_AT.y), townSiteMap([{ ...SITE_AT, codes: still }]));
    expect([sites.codeAt(SITE_AT.x + 4, SITE_AT.y + 2), sites.codeAt(SITE_AT.x + 4, SITE_AT.y + 30)]).toEqual([
      SITE.cleared,
      SITE.wild,
    ]);
    // Your own over both.
    sites.set(OWN, townSiteMap([{ ...SITE_AT, codes: Uint8Array.from({ length: 32 * 32 }, () => SITE.water) }]));
    expect(sites.codeAt(SITE_AT.x + 4, SITE_AT.y + 2)).toBe(SITE.water);
  });
});

/** A neighbour's yard on its own land, its land's corner at (`x`, `y`), the first of its plots owned. */
const still = (x: number, y: number) => {
  const own = bareLand(24, 16, [], [12, 8]);
  return { yard: { land: own }, owned: own.plots.map((_p, n) => n === 0), tiles: { x, y } };
};

describe("a neighbour's yard held still, far out", () => {
  test("is kept while it is held, and goes with it: after twenty neighbourhoods passed, only the stills held now are kept", () => {
    const sites = new FarSites();
    const stills = new StillMaps(sites);
    // Twenty neighbourhoods of three yards each, passed one after another: each one's stills let go as the next is shown.
    let shown: ReturnType<typeof still>[] = [];
    for (let n = 0; n < 20; n++) {
      for (const s of shown) stills.gone(s.yard);
      shown = [0, 1, 2].map((k) => still(SITE_AT.x + n * 200 + k * 30, SITE_AT.y));
      stills.told(shown);
      expect([stills.size, sites.size]).toEqual([3, 3]);
    }
    // A yard let go draws from its town's map again: nothing of it is said there.
    const [first] = shown;
    if (first === undefined) throw new Error("none shown");
    stills.gone(first.yard);
    expect([stills.size, sites.size]).toEqual([2, 2]);
    expect(sites.codeAt(first.tiles.x + 1, first.tiles.y + 1)).toBe(SITE.country);
  });

  test("let go while another yard is shown there since keeps the one shown", () => {
    const sites = new FarSites();
    const stills = new StillMaps(sites);
    const old = still(SITE_AT.x, SITE_AT.y);
    stills.told([old]);
    // The same site's still fetched fresh: a new yard on the same land, shown before the old is let go.
    const fresh = { ...old, yard: { land: old.yard.land } };
    stills.told([fresh]);
    stills.gone(old.yard);
    expect([stills.size, sites.size]).toEqual([1, 1]);
  });
});

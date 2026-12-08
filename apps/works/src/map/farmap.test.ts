/**
 * The far map as a player meets it (`map/country.ts`, `map/draw.ts`, `map/tiles.ts`, `home/drawing.ts`):
 * a claim is a claim whether or not its holder's name is known; land drawn before a town's lanes came
 * is drawn again once they have; what can be pressed is drawn; names come when what they need comes;
 * and the land a view needs is made and kept, however large the screen.
 */
import { describe, expect, test } from "bun:test";

import { makeCanvas } from "@sequoia-leaf/kit/util.ts";
import { mapShape, outlineOf, type Parcel } from "@sequoia-leaf/land";

// The land's blocks are canvases: a document whose canvases take any drawing and keep none of it, but
// give the pixels a picture is written in (`createImageData`), as a canvas does.
const inert: () => unknown = new Proxy(() => inert, { get: () => inert, set: () => true });
const pixels = (w: number, h: number): { data: Uint8ClampedArray; width: number; height: number } => ({
  data: new Uint8ClampedArray(w * h * 4),
  width: w,
  height: h,
});
const ctx = new Proxy<Record<string, unknown>>(
  { createImageData: pixels },
  {
    get: (t, k) => (typeof k === "string" && k in t ? t[k] : inert),
    set: () => true,
  },
);
const canvas = (): unknown =>
  new Proxy<Record<string, unknown>>(
    { getContext: () => ctx },
    {
      get: (t, k) => (typeof k === "string" && k in t ? t[k] : inert),
      set: () => true,
    },
  );
Object.defineProperty(globalThis, "document", { value: { createElement: canvas }, configurable: true });
const { heldBy } = await import("../home/sites.ts");
const { CapitalNames, siteLook } = await import("./country.ts");
const { LandTiles, Needed } = await import("./tiles.ts");
const { TownDrawing } = await import("../home/drawing.ts");
const { MapDrawing, YARD_COMING } = await import("./draw.ts");
const { drivingPx } = await import("../zoom.ts");

const site = (n: number, x: number): Parcel => ({
  n,
  kind: "home",
  town: 0,
  x,
  y: 0,
  w: 30,
  h: 30,
  cut: { x: x + 15, y: 15 },
  gate: null,
  way: [],
  area: 900,
  hash: n,
});

describe("who holds a site, far out", () => {
  test("a site somebody holds is theirs on the map even when their name is not known; the name is only what its plate says", () => {
    const held = heldBy([
      { site: 7, name: null },
      { site: 8, name: "Quillon" },
    ]);
    const mine = { x: 900, y: 0, w: 30, h: 30 };
    expect([
      siteLook(site(7, 0), mine, held),
      siteLook(site(8, 100), mine, held),
      siteLook(site(9, 200), mine, held),
    ]).toEqual(["taken", "taken", "free"]);
    expect(siteLook(site(10, 900), mine, held)).toBe("yours");
    expect([held.get(7), held.get(8)]).toEqual([null, "Quillon"]);
  });

  test("a site of one of your yards is yours (gold) from the moment the page has it, an outpost just taken included, though Leaf's list still says somebody's or nobody's", () => {
    const held = heldBy([{ site: 8, name: "Quillon" }]);
    const own = new Set([8, 9]);
    expect([siteLook(site(8, 100), null, held, false, own), siteLook(site(9, 200), null, held, true, own)]).toEqual([
      "yours",
      "yours",
    ]);
  });
});

/** Who holds a site in the plates' test: every site but 9, which is free. */
const whose = (p: Parcel): string | null => (p.n === 9 ? null : `Holder ${p.n}`);

describe("a held site's plates", () => {
  test("its name and its holder's; while its yard is coming, a line under them, the first of a held site's to give way where plates crowd", () => {
    const grass = { chunk: () => new Uint8Array(0), more: () => new Uint8Array(0), at: () => 1 };
    const map = new MapDrawing({
      land: grass,
      outline: () => outlineOf(new Uint8Array(900).fill(1), 30, 0, 0, 30, 30),
      sitesIn: () => [site(7, 0), site(8, 40), site(9, 80)],
      lines: () => [],
      squares: () => [],
      props: () => [],
      townMap: null,
      regionMap: null,
    });
    const sc = { s: 4, c: { x: 0, y: 0 }, w: 480, h: 120 };
    const said = (coming?: (p: Parcel) => boolean) =>
      map.plates(sc, 64, (p) => `Site ${p.n}`, whose, null, coming).map((q) => `${q.rank} ${q.text}`);
    expect(said()).toEqual(["1 Site 7", "1 Holder 7", "1 Site 8", "1 Holder 8", "3 Site 9"]);
    // Coming at 7, and asked of a free site too (9): only a held site says it.
    expect(said((p) => p.n !== 8)).toEqual([
      "1 Site 7",
      "1 Holder 7",
      `2 ${YARD_COMING}`,
      "1 Site 8",
      "1 Holder 8",
      "3 Site 9",
    ]);
  });
});

describe("the land's blocks", () => {
  test("a block made before a town's lanes came is made again once they have, and only the blocks they touch", () => {
    const lanes = { laid: false };
    // Road along row 40 once the lanes have come; grass before.
    const land = {
      chunk: () => new Uint8Array(0),
      more: () => new Uint8Array(0),
      at: (_x: number, y: number) => (lanes.laid && y === 40 ? 9 : 1),
    };
    const tiles = new LandTiles(land, []);
    const box = { x0: 0, y0: 0, x1: 95, y1: 95 };
    while (tiles.making(4, box)) tiles.work(new Needed(box, [{ s: 4, box }]), 1000, () => performance.now());
    expect(tiles.blocks(4, box).length).toBe(9);
    lanes.laid = true;
    tiles.changed({ x0: 0, y0: 38, x1: 95, y1: 42 });
    // The three blocks along row 40 are made again; the six off it are kept.
    expect(tiles.blocks(4, box).length).toBe(6);
    expect(tiles.making(4, box)).toBe(true);
  });
});

describe("what can be pressed is drawn", () => {
  test("the chooser draws its sites at every step it has, the furthest a 16th of a pixel a tile, and a press finds one there; the country's map draws none so far out, and presses none", () => {
    const grass = { chunk: () => new Uint8Array(0), more: () => new Uint8Array(0), at: () => 1 };
    const town = new TownDrawing({
      sites: [site(7, 0)],
      outline: () => outlineOf(new Uint8Array(900).fill(1), 30, 0, 0, 30, 30),
      lanes: [],
      square: { x: 200, y: 200, w: 12, h: 8 },
      map: null,
      land: grass,
      props: [],
    });
    for (const s of [1 / 16, 1 / 8, 1 / 4, 1 / 2, 2, 8]) {
      expect(town.map.showsSites(s)).toBe(true);
      expect(town.siteAt(15, 15, 4, s)).toBe(7);
    }
    const country = new MapDrawing({
      land: grass,
      outline: () => outlineOf(new Uint8Array(900).fill(1), 30, 0, 0, 30, 30),
      sitesIn: () => [site(7, 0)],
      lines: () => [],
      squares: () => [],
      props: () => [],
      townMap: null,
      regionMap: null,
    });
    expect([country.showsSites(1 / 16), country.showsSites(1 / 8), country.showsSites(1 / 4)]).toEqual([
      false,
      false,
      true,
    ]);
  });
});

/** A maker of `n` names, a site a step, once the capital's part is here: as `siteNamesSteps` makes them. */
function maker(part: { here: boolean }, n: number) {
  return (into: Map<number, string>) =>
    part.here
      ? (function* () {
          for (let k = 0; k < n; k++) {
            into.set(k, `Site ${k}`);
            yield;
          }
          return into;
        })()
      : null;
}

describe("the capital's sites' names", () => {
  test("are made once the capital's part is there, whenever it comes: not only when the map was opened", () => {
    const part = { here: false };
    const names = new CapitalNames(maker(part, 3));
    expect([names.step(Infinity), names.now.size]).toEqual([false, 0]);
    part.here = true;
    expect([names.step(Infinity), names.now.get(2), names.whole]).toEqual([true, "Site 2", true]);
  });

  test("no name is made where they are read: a frame that draws them makes none, and a frame's making stops at its budget", () => {
    const names = new CapitalNames(maker({ here: true }, 425));
    // Read as a frame drawing plates reads them, as often as it likes: nothing is made.
    for (let k = 0; k < 50; k++) expect(names.now.size).toBe(0);
    // Made ahead, a frame's share at a time: a clock that moves a millisecond a name, a budget of two: two a frame, none begun past it.
    const clock = { t: 0 };
    const tick = () => clock.t++;
    let frames = 0;
    while (!names.step(clock.t + 2, tick)) {
      frames++;
      expect(names.made).toBeLessThanOrEqual(2);
      // The frame's plates show those made so far, the nearest the square first, and make none.
      const seen = names.now.size;
      expect(names.now.size).toBe(seen);
    }
    expect([names.now.size, frames]).toEqual([425, Math.ceil(425 / 2) - 1]);
  });
});

describe("the land a view needs", () => {
  test("at 5120 by 2880 on the rung a trap is driven on, the land the sheet needs is made, and the making ends with the view still", () => {
    const land = { chunk: () => new Uint8Array(0), more: () => new Uint8Array(0), at: () => 1 };
    const tiles = new LandTiles(land, []);
    const s = drivingPx(5120, 2880);
    // The sheet being made: the view and a margin of 384 pixels each way, in tiles.
    const box = { x0: 32_000, y0: 32_000, x1: 32_000 + (5120 + 768) / s, y1: 32_000 + (2880 + 768) / s };
    let rounds = 0;
    while (tiles.making(s, box) && rounds < 400) {
      tiles.work(new Needed(box, [{ s, box }]), 50, () => performance.now());
      rounds++;
    }
    expect(tiles.making(s, box)).toBe(false);
  }, 60_000);
});

describe("the country's far map", () => {
  test("at 5120 by 2880, a 16th of a pixel a tile, the far map's blocks the sheet needs are made, and the making ends", () => {
    const shape = mapShape("region", { x: 32_768, y: 32_768 });
    const country = new MapDrawing({
      land: { chunk: () => new Uint8Array(0), more: () => new Uint8Array(0), at: () => 1 },
      outline: () => outlineOf(new Uint8Array(900).fill(1), 30, 0, 0, 30, 30),
      sitesIn: () => [],
      lines: () => [],
      squares: () => [],
      props: () => [],
      townMap: null,
      regionMap: { texels: new Uint8Array(shape.side * shape.side), shape },
    });
    // The sheet being made: the view and a margin of 384 pixels each way, at a 16th of a pixel a tile.
    const sc = { s: 1 / 16, c: { x: 1000, y: 1000 }, w: 5120 + 768, h: 2880 + 768 };
    let rounds = 0;
    while (!country.made(sc) && rounds < 400) {
      country.prepare(sc, 50, () => performance.now());
      rounds++;
    }
    expect(country.made(sc)).toBe(true);
  }, 60_000);

  test("far out, a picture reads only the roads near it, never every road in the country", () => {
    const reads = { n: 0 };
    // A road of two points, its points counted each time they are read.
    const road = (x: number, y: number) => {
      const points = [
        { x, y },
        { x: x + 40, y },
      ];
      return {
        kind: "road" as const,
        get points() {
          reads.n++;
          return points;
        },
      };
    };
    // 500 roads 2,000 tiles apart over the country west of x 49,040, and one through the picture east of them.
    const roads = [
      ...Array.from({ length: 500 }, (_, n) => road(1000 + (n % 25) * 2000, 1000 + Math.floor(n / 25) * 2000)),
      road(50_200, 33_000),
    ];
    const country = new MapDrawing({
      land: { chunk: () => new Uint8Array(0), more: () => new Uint8Array(0), at: () => 1 },
      outline: () => outlineOf(new Uint8Array(900).fill(1), 30, 0, 0, 30, 30),
      sitesIn: () => [],
      lines: () => roads,
      squares: () => [],
      props: () => [],
      townMap: null,
      regionMap: null,
    });
    // A tile of the far map, a quarter of a pixel a tile: 1,024 tiles a side from (50,000, 32,768).
    const sc = { s: 1 / 4, c: { x: 12_500, y: 8192 }, w: 256, h: 256 };
    const marking = { look: () => "free" as const, holder: () => null, picked: null };
    const { g } = makeCanvas(256, 256);
    country.draw(g, sc, marking);
    reads.n = 0;
    country.draw(g, sc, marking);
    // The one road there (its points read as it is drawn, a read a point and one more): not the other 500.
    expect(reads.n).toBeGreaterThan(0);
    expect(reads.n).toBeLessThanOrEqual(4);
  });

  test("far out, the far map's tiles make no picture of a site: each tile's sites in one picture, made once for every tile", () => {
    const made = { n: 0 };
    const was = Reflect.get(globalThis, "document");
    // Canvases that keep their size, as a page's do, each counted.
    const kept = (): unknown => {
      made.n++;
      return { width: 300, height: 150, getContext: () => ctx };
    };
    Object.defineProperty(globalThis, "document", { value: { createElement: kept }, configurable: true });
    // 64 sites of 208 tiles a side, a 2 tile road between, as the capital's largest.
    const big = outlineOf(new Uint8Array(208 * 208).fill(1), 208, 0, 0, 208, 208);
    const sites = Array.from({ length: 64 }, (_, n) => ({
      ...site(n, 0),
      x: 30_000 + (n % 8) * 210,
      y: 30_000 + Math.floor(n / 8) * 210,
      w: 208,
      h: 208,
    }));
    const country = new MapDrawing({
      land: { chunk: () => new Uint8Array(0), more: () => new Uint8Array(0), at: () => 1 },
      outline: () => big,
      sitesIn: (b) => sites.filter((p) => p.x < b.x1 && p.x + p.w > b.x0 && p.y < b.y1 && p.y + p.h > b.y0),
      lines: () => [],
      squares: () => [],
      props: () => [],
      townMap: null,
      regionMap: null,
    });
    const marking = { look: () => "taken" as const, holder: () => "Holder", picked: null };
    const { g } = makeCanvas(256, 256);
    made.n = 0;
    // Every tile over them at a pixel a tile and at a half.
    for (const s of [1, 1 / 2])
      for (let ty = Math.floor((30_000 * s) / 256); ty * 256 < 31_700 * s; ty++)
        for (let tx = Math.floor((30_000 * s) / 256); tx * 256 < 31_700 * s; tx++)
          country.draw(g, { s, c: { x: tx * 256, y: ty * 256 }, w: 256, h: 256 }, marking);
    Object.defineProperty(globalThis, "document", { value: was, configurable: true });
    // The one picture a tile's sites are written in: never one of a site's own.
    expect(made.n).toBe(1);
  });
});

/**
 * What the country's far rungs know of the land and of who holds which site (`map/country.ts`,
 * `map/tiles.ts`): a claim is a claim whether or not its holder's name is known, and land drawn before
 * a town's lanes came is drawn again once they have.
 */
import { describe, expect, test } from "bun:test";

import type { Parcel } from "@sequoia-leaf/land";

// The land's blocks are canvases: a document whose canvases take any drawing and keep none of it.
const inert: () => unknown = new Proxy(() => inert, { get: () => inert, set: () => true });
Object.defineProperty(globalThis, "document", { value: { createElement: () => inert }, configurable: true });
const { heldBy } = await import("../home/sites.ts");
const { siteLook } = await import("./country.ts");
const { LandTiles } = await import("./tiles.ts");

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
});

describe("the land's blocks", () => {
  test("a block made before a town's lanes came is made again once they have, and only the blocks they touch", () => {
    const lanes = { laid: false };
    // Road along row 40 once the lanes have come; grass before.
    const land = { chunk: () => new Uint8Array(0), at: (_x: number, y: number) => (lanes.laid && y === 40 ? 9 : 1) };
    const tiles = new LandTiles(land, []);
    const box = { x0: 0, y0: 0, x1: 95, y1: 95 };
    while (tiles.making(4, box)) tiles.work(4, box, 1000, () => performance.now());
    expect(tiles.blocks(4, box).length).toBe(9);
    lanes.laid = true;
    tiles.changed({ x0: 0, y0: 38, x1: 95, y1: 42 });
    // The three blocks along row 40 are made again; the six off it are kept.
    expect(tiles.blocks(4, box).length).toBe(6);
    expect(tiles.making(4, box)).toBe(true);
  });
});

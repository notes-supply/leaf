/**
 * Where a road crosses water on the map (`map/tiles.ts`, `map/looks.ts`): the land lays a crossing as
 * road ground and says in the tile's kind whether it is a bridge or a ford (`MORE.road`); the map
 * draws planks with a rail along each side over the water where it says bridge, and a ford's stones
 * where it says ford, never plain road.
 */
import { describe, expect, test } from "bun:test";

import { SEED as G } from "@sequoia-leaf/country/ground";
import { LAND_CHUNK, MORE } from "@sequoia-leaf/land";

// The land's blocks are canvases: a document whose canvases keep the pixels last put on them.
const inert: () => unknown = new Proxy(() => inert, { get: () => inert, set: () => true });
type Img = { data: Uint8ClampedArray; width: number; height: number };
/** The pixels last put on each canvas made. */
const keptOn = new WeakMap<object, { img: Img | null }>();
const canvas = (): unknown => {
  const kept: { img: Img | null } = { img: null };
  const g = {
    createImageData: (w: number, h: number): Img => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    putImageData: (img: Img) => {
      kept.img = img;
    },
  };
  const c = new Proxy<Record<string, unknown>>(
    { getContext: () => g },
    { get: (t, k) => (typeof k === "string" && k in t ? t[k] : inert), set: () => true },
  );
  keptOn.set(c, kept);
  return c;
};
Object.defineProperty(globalThis, "document", { value: { createElement: canvas }, configurable: true });
const { LandTiles, Needed } = await import("./tiles.ts");
const { COLOURS: C } = await import("./looks.ts");

/**
 * A river six tiles wide down columns 40 to 45; a road three tiles wide across it on rows 20 to 22,
 * laid there as a bridge, and on rows 60 to 62 as a ford over the shallows.
 */
const river = (x: number): boolean => x >= 40 && x <= 45;
const crossing = (x: number, y: number): number =>
  !river(x) ? 0 : y >= 20 && y <= 22 ? MORE.road.bridge : y >= 60 && y <= 62 ? MORE.road.ford : 0;
const land = {
  chunk: () => new Uint8Array(0),
  at: (x: number, y: number): number =>
    crossing(x, y) !== 0 || (y >= 20 && y <= 22) || (y >= 60 && y <= 62)
      ? G.road
      : river(x)
        ? y > 40
          ? G.shallows
          : G.water
        : G.grass,
  more: (cx: number, cy: number): Uint8Array => {
    const out = new Uint8Array(LAND_CHUNK * LAND_CHUNK * MORE.bytes);
    for (let j = 0; j < LAND_CHUNK; j++)
      for (let i = 0; i < LAND_CHUNK; i++)
        out[(j * LAND_CHUNK + i) * MORE.bytes + MORE.kind] = crossing(cx * LAND_CHUNK + i, cy * LAND_CHUNK + j);
    return out;
  },
};

/** The colours of a tile's pixels at `k` pixels a tile, row by row. */
function tileOf(k: number, tx: number, ty: number): number[] {
  const tiles = new LandTiles(land, []);
  const box = { x0: tx, y0: ty, x1: tx + 1, y1: ty + 1 };
  while (tiles.making(k, box)) tiles.work(new Needed(box, [{ s: k, box }]), 1000, () => performance.now());
  const [block] = tiles.blocks(k, box);
  const img = block === undefined ? null : (keptOn.get(block.canvas)?.img ?? null);
  if (block === undefined || img === null) throw new Error("No block");
  const px = new Uint32Array(img.data.buffer);
  const out: number[] = [];
  for (let v = 0; v < k; v++)
    for (let u = 0; u < k; u++) out.push(px[((ty - block.y0) * k + v) * img.width + (tx - block.x0) * k + u] ?? 0);
  return out;
}

describe("a road over water", () => {
  test("where the land says bridge: planks, with a rail along the side over the water; never plain road", () => {
    for (const k of [4, 6, 8]) {
      const edge = tileOf(k, 42, 20);
      const middle = tileOf(k, 42, 21);
      // The bridge runs across the river, east to west: its north edge is a rail, its middle planks and their seams.
      expect(edge.slice(0, k)).toEqual(Array.from({ length: k }, () => C.rail));
      expect(new Set(middle)).toEqual(new Set([C.plank, C.seam]));
    }
  });

  test("where the land says ford: stones in the shallows; never plain road", () => {
    for (const k of [4, 6, 8]) {
      const ford = new Set(tileOf(k, 42, 61));
      expect([ford.has(C.boulder), ford.has(C.shallow), ford.has(C.road)]).toEqual([true, true, false]);
    }
  });

  test("beside it, road on land is road", () => {
    expect(new Set(tileOf(6, 30, 21)).has(C.road)).toBe(true);
  });
});

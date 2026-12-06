/**
 * The country's ground with nothing on it (`source.ts`), on the test country (`test/country.ts`):
 * seed 15 with its towns, three roads laid by hand and one home site. A box painted alone is the same
 * to the pixel as that box cut from a larger painting; a box's key is where it lies in the country,
 * whatever the page's origin, and equal keys paint equal pixels; a wood's floor is the yard's wild
 * floor where nothing lights it; and a chunk of every ground paints within the budget
 * (`docs/COUNTRY.md`, section 11: 200 ns a pixel).
 */
import { afterEach, describe, expect, test } from "bun:test";

import { LAND } from "@sequoia-leaf/factory";
import { makeCanvas, rng } from "@sequoia-leaf/kit/util.ts";

import { GROUNDS, JOINS, testCountry } from "../../../test/country.ts";
import type { Box } from "../../ground-source.ts";
import { runAt } from "../../origin.ts";
import { floorOf, pack, wildFloor } from "../ground.ts";
import { woods } from "./floors.ts";
import { G, M, WOOD } from "./looks.ts";
import { paintAll, patchOf } from "./paint.ts";
import { Pixels } from "./pixels.ts";
import { countryGround } from "./source.ts";

const region = testCountry();
const PLACES = Object.entries({ ...GROUNDS, ...JOINS });

/** A box painted alone, as numbers. */
function alone(b: Box): Uint32Array {
  const out = new Uint32Array(b.w * b.h);
  paintAll(region, b.x, b.y, b.w, b.h, out);
  return out;
}

/**
 * What the source paints for a box of the page, on a canvas of the kit's (`makeCanvas`) whose 2D
 * context, here, keeps the pixels it is given.
 */
function throughSource(b: Box): Uint32Array {
  const kept: { px: Uint32Array } = { px: new Uint32Array(0) };
  const context = {
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    putImageData: (img: { data: Uint8ClampedArray }) => (kept.px = new Uint32Array(img.data.buffer)),
  };
  const canvas = { width: 0, height: 0, getContext: () => context };
  Object.defineProperty(globalThis, "document", { value: { createElement: () => canvas }, configurable: true });
  try {
    const steps = countryGround(region).painting(makeCanvas(b.w, b.h).g, b, () => false);
    while (!steps.next().done);
  } finally {
    Reflect.deleteProperty(globalThis, "document");
  }
  return kept.px;
}

/** How many tiles of the chunk at `at` (the country's pixels) are what `is` says, by their ground and kind byte. */
function tilesIn(at: { x: number; y: number }, is: (g: number, kind: number) => boolean): number {
  let n = 0;
  for (let ty = at.y / 16; ty < at.y / 16 + 6; ty++)
    for (let tx = at.x / 16; tx < at.x / 16 + 8; tx++) {
      const more = region.land.more(tx >> 5, ty >> 5);
      if (is(region.land.at(tx, ty), more[((ty & 31) * 32 + (tx & 31)) * 4 + 2] ?? 0)) n++;
    }
  return n;
}

/** How long painting took, in milliseconds. */
function time(paint: () => void): number {
  const began = performance.now();
  paint();
  return performance.now() - began;
}

afterEach(() => runAt({ x: 0, y: 0 }));

describe("the country's ground", () => {
  test("the test country holds every ground and join where it says, so what follows is tested on each", () => {
    for (const [name, at] of Object.entries(GROUNDS))
      expect([name, tilesIn(at, (g) => g === at.ground) >= 18]).toEqual([name, true]);
    expect(tilesIn(JOINS.bridge, (g, k) => g === G.road && (k & M.bridge) !== 0)).toBeGreaterThan(10);
    expect(tilesIn(JOINS.ford, (g, k) => g === G.road && (k & M.ford) !== 0)).toBeGreaterThan(10);
  });

  test("over 200 boxes across the grounds, a box painted alone is, to the pixel, that box cut from a larger painting", () => {
    const r = rng(15);
    for (let n = 0; n < 200; n++) {
      const [, place] = PLACES[n % PLACES.length] ?? ["", GROUNDS.grass];
      const b = {
        x: place.x + Math.floor(r() * 200),
        y: place.y + Math.floor(r() * 150),
        w: 1 + Math.floor(r() * 140),
        h: 1 + Math.floor(r() * 110),
      };
      const pad = {
        l: Math.floor(r() * 70),
        t: Math.floor(r() * 70),
        r: Math.floor(r() * 70),
        b: Math.floor(r() * 70),
      };
      const big = { x: b.x - pad.l, y: b.y - pad.t, w: b.w + pad.l + pad.r, h: b.h + pad.t + pad.b };
      const whole = alone(big);
      const own = alone(b);
      let differ = 0;
      for (let y = 0; y < b.h; y++)
        for (let x = 0; x < b.w; x++) if (own[y * b.w + x] !== whole[(y + pad.t) * big.w + x + pad.l]) differ++;
      expect([n, differ]).toEqual([n, 0]);
    }
  });

  test("a box's key is where it lies in the country, whatever yard's corner the page's space is at, and equal keys paint equal pixels", () => {
    const src = countryGround(region);
    const r = rng(7);
    for (let n = 0; n < 40; n++) {
      const [, place] = PLACES[n % PLACES.length] ?? ["", GROUNDS.grass];
      const b = { x: place.x + Math.floor(r() * 64), y: place.y + Math.floor(r() * 48), w: 128, h: 96 };
      const corner = { x: place.x - Math.floor(r() * 5000), y: place.y - Math.floor(r() * 5000) };
      runAt({ x: 0, y: 0 });
      const key = src.key(b, () => false);
      const px = throughSource(b);
      runAt(corner);
      const there = { ...b, x: b.x - corner.x, y: b.y - corner.y };
      expect(src.key(there, () => true)).toBe(key);
      expect(throughSource(there)).toEqual(px);
      expect(src.key({ ...there, x: there.x + 1 }, () => false)).not.toBe(key);
    }
  });

  test("land told changed under a box gives it another key, and the revision moves; a box whose pixels do not read that land keeps its key", () => {
    const src = countryGround(region);
    const near = { x: GROUNDS.grass.x, y: GROUNDS.grass.y, w: 128, h: 96 };
    const far = { x: GROUNDS.sand.x, y: GROUNDS.sand.y, w: 128, h: 96 };
    const [nearKey, farKey] = [src.key(near, () => false), src.key(far, () => false)];
    // Ten tiles to its east: within what a pixel of it may read (its patch, and a bridge's way past that).
    const tx = near.x / 16 + 8 + 9;
    src.changed({ x0: tx, y0: near.y / 16, x1: tx + 1, y1: near.y / 16 + 1 });
    expect(src.revision).toBe(1);
    expect(src.key(near, () => false)).not.toBe(nearKey);
    expect(src.key(far, () => false)).toBe(farKey);
    // One more tile away and nothing of it is read.
    const other = countryGround(region);
    other.changed({ x0: tx + 1, y0: near.y / 16, x1: tx + 2, y1: near.y / 16 + 1 });
    expect(other.key(near, () => false)).toBe(nearKey);
  });

  test("a lone tile deep in a wood, drawn as the road round it, is plain road and no ford", () => {
    // Deep in a wood and a ford are the same bit of a tile's kind byte, each for its own ground.
    const at = GROUNDS.road;
    const row = (lone: boolean): Uint32Array => {
      const patch = patchOf(region, at.x, at.y, 128, 96);
      const plain = (i: number): boolean =>
        patch.look[i] === G.road && ((patch.kind[i] ?? 0) & (M.bridge | M.ford)) === 0;
      const i = patch.look.findIndex(
        (_, k) =>
          k % patch.w > 1 &&
          k % patch.w < patch.w - 2 &&
          plain(k) &&
          plain(k - 1) &&
          plain(k + 1) &&
          plain(k - patch.w) &&
          plain(k + patch.w),
      );
      expect(i).toBeGreaterThan(0);
      if (lone) [patch.look[i], patch.kind[i]] = [G.trees, M.ford];
      const out = new Uint32Array(8);
      const [tx, ty] = [patch.tx0 + (i % patch.w), patch.ty0 + Math.floor(i / patch.w)];
      new Pixels(patch).row(out, 0, tx * 16 + 4, ty * 16 + 8, 8);
      return out;
    };
    expect([...row(true)]).toEqual([...row(false)]);
  });

  test("a wood's floor is painted by its own kind of wood", () => {
    // The tile's kind byte reaches its floor: with every tree tile's kind of wood made another, the wood paints otherwise.
    const at = GROUNDS.trees;
    const rows = (other: boolean): number[] => {
      const patch = patchOf(region, at.x, at.y, 128, 96);
      if (other) patch.look.forEach((g, i) => g === G.trees && (patch.kind[i] = (patch.kind[i] ?? 0) ^ 1));
      const out = new Uint32Array(128 * 4);
      const pixels = new Pixels(patch);
      for (let r = 0; r < 4; r++) pixels.row(out, r * 128, at.x, at.y + 40 + r, 128);
      return [...out];
    };
    expect(rows(true)).not.toEqual(rows(false));
  });

  test("where nothing lights or shades it, the floor deep in a broadleaf wood is the yard's wild floor, pixel for pixel, so the two meet without a line", () => {
    const differ: { x: number; y: number }[] = [];
    for (let y = 0; y < 200; y++)
      for (let x = 0; x < 300; x++) {
        const at = { x: 523_000 + x * 3, y: 531_000 + y * 2 };
        if (woods(at.x, at.y, WOOD.broad, 1, 0) !== pack(wildFloor(at.x, at.y))) differ.push(at);
      }
    expect(differ).toEqual([]);
  });

  test("a chunk of every ground and every join paints within 200 ns a pixel on the build machine", () => {
    // Measured on the build machine (Bun 1.4.5, one core, 2026-12-06, the second pass), ns a pixel in
    // its time, the fastest of 40 rounds: grass 120, trees 99, clay 179, stone 125, water 64, road 163,
    // sand 134, shallows 101, marsh 129, bare rock 106, rock face 153, bridge 80, ford 112, square 136,
    // lake shore 132, gate 124.
    // Each is held by its fastest round, a round painting every place once, and in the build
    // machine's time: the yard's own floor is painted in the same rounds, and it paints a chunk in
    // `YARD` ns a pixel there at rest, so a machine busy with other work (as under `bun run verify`,
    // every workspace's tests at once) or another machine is allowed for.
    const YARD = 90;
    const yard = floorOf(LAND);
    const yardChunk = (out: Uint32Array, x0: number, y0: number): void => {
      for (let y = 0; y < 96; y++) for (let x = 0; x < 128; x++) out[y * 128 + x] = pack(yard(x0 + x, y0 + y, false));
    };
    const out = new Uint32Array(128 * 96);
    const round = (): number[] => [
      time(() => yardChunk(out, 768, 576)),
      ...PLACES.map(([, at]) => time(() => paintAll(region, at.x, at.y, 128, 96, out))),
    ];
    for (let k = 0; k < 10; k++) round();
    const best = round();
    for (let k = 1; k < 20; k++) round().forEach((ms, n) => (best[n] = Math.min(best[n] ?? ms, ms)));
    const scale = YARD / (((best[0] ?? 0) * 1e6) / (128 * 96));
    const over = PLACES.filter((_, n) => (((best[n + 1] ?? 0) * 1e6) / (128 * 96)) * scale > 200);
    expect(over.map(([name]) => name)).toEqual([]);
  });
});

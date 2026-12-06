/**
 * Every far rung at its own pixels (`map/draw.ts`, `map/tiles.ts`): until a rung's own picture has
 * come it shows the next rung out's at the whole ratio, never more; a far map is drawn at a pixel a
 * texel or less, or twice for a moment, never larger, so the first frame after a jump is never a
 * blown-up texel; and with land workers the view's own blocks are asked of them first, as many as
 * they take.
 */
import { describe, expect, test } from "bun:test";

import { mapShape } from "@sequoia-leaf/land";

// The land's blocks and the far maps are canvases: a document whose canvases keep nothing, but log how
// large each picture is drawn.
const inert: () => unknown = new Proxy(() => inert, { get: () => inert, set: () => true });
const drawn: { sw: number; dw: number }[] = [];
const ctx = new Proxy<Record<string, unknown>>(
  {
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    drawImage: (...a: number[]) => {
      // drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh): how many times its own size a source is drawn.
      if (a.length === 9) drawn.push({ sw: Number(a[3]), dw: Number(a[7]) });
    },
  },
  { get: (t, k) => (typeof k === "string" && k in t ? t[k] : inert), set: () => true },
);
// Not a promise's thenable, as a canvas is not: a picture a worker answers with is one.
const canvas = (): unknown =>
  new Proxy<Record<string, unknown>>(
    { getContext: () => ctx, width: 64, height: 64 },
    { get: (t, k) => (k === "then" ? undefined : typeof k === "string" && k in t ? t[k] : inert), set: () => true },
  );
Object.defineProperty(globalThis, "document", { value: { createElement: canvas }, configurable: true });
const { makeCanvas } = await import("@sequoia-leaf/kit/util.ts");
const { layersOf, MapDrawing } = await import("./draw.ts");
const { LandTiles, Needed } = await import("./tiles.ts");
const { testCountry } = await import("../../test/country.ts");

describe("a rung's pictures", () => {
  test("are its own over the next rung in's at half and the next rung out's at the whole ratio between them: never more than three times, and twice but at the driving rung", () => {
    for (const s of [6, 5, 4, 2, 1, 1 / 2, 1 / 4, 1 / 8]) {
      const layers = layersOf(s);
      expect(layers.at(-1)).toEqual([s, 1]);
      for (const [grain, times] of layers) {
        expect(grain * times).toBe(s);
        expect(times).toBeLessThanOrEqual(s >= 4 ? 5 : 2);
      }
    }
    expect(layersOf(1)).toEqual([
      [1 / 2, 2],
      [2, 1 / 2],
      [1, 1],
    ]);
    expect(layersOf(6)).toEqual([
      [2, 3],
      [6, 1],
    ]);
  });

  test("a far map is drawn at a pixel a texel or less, or at twice: never a texel blown up, as on the first frame after a jump", () => {
    const town = { x: 32_768, y: 32_768 };
    const shape = mapShape("town", town);
    const map = new MapDrawing({
      land: { chunk: () => new Uint8Array(0), more: () => new Uint8Array(0), at: () => 1 },
      outline: () => {
        throw new Error("No site");
      },
      sitesIn: () => [],
      lines: () => [],
      squares: () => [],
      props: () => [],
      townMap: { texels: new Uint8Array(shape.side * shape.side), shape },
      regionMap: null,
    });
    for (const s of [6, 2, 1, 1 / 2, 1 / 4, 1 / 8, 1 / 16, 1 / 32]) {
      drawn.length = 0;
      map.draw(
        makeCanvas(1280, 720).g,
        { s, c: { x: Math.round(town.x * s) - 640, y: Math.round(town.y * s) - 360 }, w: 1280, h: 720 },
        {
          look: () => "free",
          holder: () => null,
          picked: null,
        },
      );
      for (const d of drawn) expect(d.dw / d.sw).toBeLessThanOrEqual(2);
      // The town's far map is drawn only where its texel is a pixel or less, or twice one: at an eighth of a pixel a tile and out.
      expect(drawn.length > 0).toBe(s <= 1 / 8);
    }
  });
});

describe("a rung slow to fill", () => {
  test("from a pixel a tile out, asks the next rung out's blocks for the view first, then its own from the middle outward", () => {
    const asked: string[] = [];
    const land = { chunk: () => new Uint8Array(0), more: () => new Uint8Array(0), at: () => 1 };
    const makers = {
      free: true,
      cells: (_x: number, _y: number, k: number) => {
        asked.push(`cells ${k}`);
        return new Promise<CanvasImageSource | null>(() => undefined);
      },
      sketch: (_x: number, _y: number, g: number) => {
        asked.push(`sketch ${g}`);
        return new Promise<CanvasImageSource | null>(() => undefined);
      },
    };
    const map = new MapDrawing({
      land,
      outline: () => {
        throw new Error("No site");
      },
      sitesIn: () => [],
      lines: () => [],
      squares: () => [],
      props: () => [],
      townMap: null,
      regionMap: null,
      country: { land: testCountry().land, base: { towns: [], roads: [] } },
      makers: () => makers,
    });
    // A view of 512 by 256 tiles at a pixel a tile, in a sheet a margin larger.
    const view = { s: 1, c: { x: 32_768, y: 32_768 }, w: 512, h: 256 };
    map.prepare(
      { ...view, c: { x: 32_768 - 384, y: 32_768 - 384 }, w: 512 + 768, h: 256 + 768 },
      1000,
      () => performance.now(),
      view,
    );
    const first = asked.findIndex((a) => a === "cells 1");
    // The half's blocks for the view (256 tiles a block: 3 by 2 at most), every one before the rung's own.
    expect(asked.slice(0, first).every((a) => a === "sketch 2")).toBe(true);
    expect(first).toBeGreaterThanOrEqual(2);
    expect(asked.slice(first).every((a) => a === "cells 1")).toBe(true);
  });
});

describe("a rung slow to fill on a large screen", () => {
  test("at 5120 by 2880 pixels, more than the blocks kept, its own blocks and the next rung out's are both kept until made: the making ends, each block asked for once", async () => {
    const asked = new Map<string, number>();
    const hands = { held: 0 };
    // Workers that take 1,024 blocks a frame and answer each by the next.
    const one = (job: string): Promise<CanvasImageSource | null> => {
      asked.set(job, (asked.get(job) ?? 0) + 1);
      hands.held++;
      return Promise.resolve().then(() => {
        hands.held--;
        return makeCanvas(32, 32).c;
      });
    };
    const makers = {
      get free() {
        return hands.held < 1024;
      },
      cells: (x: number, y: number, k: number) => one(`cells ${k} ${x},${y}`),
      sketch: (x: number, y: number, g: number) => one(`sketch ${g} ${x},${y}`),
    };
    const land = { chunk: () => new Uint8Array(0), more: () => new Uint8Array(0), at: () => 1 };
    const map = new MapDrawing({
      land,
      outline: () => {
        throw new Error("No site");
      },
      sitesIn: () => [],
      lines: () => [],
      squares: () => [],
      props: () => [],
      townMap: null,
      regionMap: null,
      country: { land: testCountry().land, base: { towns: [], roads: [] } },
      makers: () => makers,
    });
    // 2560 by 1440 at two device pixels a pixel, at a pixel a tile, in a sheet 384 pixels larger each way.
    const view = { s: 1, c: { x: 30_000, y: 30_000 }, w: 5120, h: 2880 };
    const sheet = { s: 1, c: { x: 30_000 - 384, y: 30_000 - 384 }, w: 5120 + 768, h: 2880 + 768 };
    // A frame: what the view needs made, then the workers' answers in.
    const frames = async (left: number): Promise<number> => {
      if (map.made(sheet) || left === 0) return left;
      map.prepare(sheet, 1000, () => performance.now(), view);
      await Promise.resolve().then(() => undefined);
      return frames(left - 1);
    };
    expect(await frames(120)).toBeGreaterThan(0);
    expect(map.made(sheet)).toBe(true);
    expect([...asked.values()].every((n) => n === 1)).toBe(true);
    expect([...asked.keys()].some((job) => job.startsWith("sketch 2 "))).toBe(true);
  }, 60_000);
});

describe("the land's blocks, given land workers", () => {
  test("are asked of them, the view's own first, as many as they take at once; made when they come", async () => {
    const asked: { x0: number; y0: number }[] = [];
    const answers: (() => void)[] = [];
    const hands = { free: 4 };
    const land = { chunk: () => new Uint8Array(0), more: () => new Uint8Array(0), at: () => 1 };
    const tiles = new LandTiles(land, [], undefined, undefined, null, () => ({
      get free() {
        return hands.free > 0;
      },
      cells: (x0: number, y0: number) => {
        hands.free--;
        asked.push({ x0, y0 });
        return new Promise<CanvasImageSource | null>((done) =>
          answers.push(() => {
            hands.free++;
            done(makeCanvas(64, 64).c);
          }),
        );
      },
      sketch: () => Promise.resolve(null),
    }));
    // A sheet of 10 by 10 blocks round a view of the middle 2 by 2, at 4 pixels a tile (a chunk a block).
    const sheet = { x0: 0, y0: 0, x1: 320, y1: 320 };
    const view = { x0: 128, y0: 128, x1: 191, y1: 191 };
    expect(tiles.work(new Needed(view, [{ s: 4, box: sheet }]), 1000, () => performance.now())).toBe(false);
    expect(asked.length).toBe(4);
    expect(asked.every((b) => b.x0 >= 128 && b.x0 < 192 && b.y0 >= 128 && b.y0 < 192)).toBe(true);
    for (const answer of answers) answer();
    await Promise.resolve();
    expect(tiles.work(new Needed(view, [{ s: 4, box: sheet }]), 1000, () => performance.now())).toBe(true);
    expect(tiles.blocks(4, view).length).toBe(4);
    expect(tiles.making(4, view)).toBe(false);
  });
});

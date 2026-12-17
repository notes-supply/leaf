import { expect, test } from "bun:test";

import { SIZE } from "@sequoia-leaf/world";

import { KEPT_SIDE, keptSpan, onTiles, terrainScale, tileGaps, TileRate } from "./country.ts";

const f = Math.fround;
/** The world point a frame's pixel `i` along one side reads (`WORLD_HERE`), in the card's 32-bit floats. */
const worldAt = (c: number, size: number, scale: number, i: number): number =>
  f(f(c) + f(f(f(i + 0.5) - f(f(size) * 0.5)) / f(scale)));
/** The scale a view's tiles are made at, and where its camera is drawn from them (`CountryView`). */
const madeAt = (c: number, size: number, scale: number): [number, number] => {
  return [terrainScale(size, 900, scale), scale < 16 ? onTiles(c, size, scale) : c];
};
/** The tile pixel a frame's pixel `i` reads (`KEPT`). */
const pixelAt = (c: number, size: number, scale: number, i: number): number => {
  const [at, on] = madeAt(c, size, scale);
  return Math.floor(f(worldAt(on, size, scale, i) * at));
};

/** The tile pixels of the world read along a sweep of the camera, at each zoom close in, outside the tiles `span` chooses. */
function missed(span: typeof keptSpan): number {
  let misses = 0;
  for (const scale of [8, 9, 10, 11, 12, 13, 14, 15, 16, 20, 24, 32, 40, 48, 64, 80, 128])
    for (const size of [191, 384, 953, 1000, 1440, 1600, 3440])
      for (let c = -40; c < SIZE + 40; c += 37.3) {
        const [at, on] = madeAt(c, size, scale);
        const [t0, t1] = span(on, size, scale, at);
        for (const i of [0, size - 1]) {
          const a = pixelAt(c, size, scale, i);
          if (a < 0 || a >= SIZE * at) continue;
          const t = Math.floor(a / KEPT_SIDE);
          if (t < t0 || t > t1) misses++;
        }
      }
  return misses;
}

test("the kept tiles chosen for a view hold every pixel of the world its frame reads, at every zoom kept and fraction of the camera", () => {
  expect(missed(keptSpan)).toBe(0);
  // A choice that reads the view as half as wide leaves tiles out: the sweep finds them.
  expect(missed((c, size, scale, at) => keptSpan(c, size / 2, scale, at))).toBeGreaterThan(0);
});

test("the streets keep the same terrain down to eight pixels a tile without shifting their edges", () => {
  for (let scale = 8; scale < 16; scale++)
    for (const size of [953, 1000, 1440, 2560, 3840])
      for (let c = 10; c < SIZE - 10; c += 41.7) {
        const [at, on] = madeAt(c, size, scale);
        if (size <= 1440) expect(at).toBe(16);
        expect(Math.abs(on - c) * scale).toBeLessThanOrEqual(0.5 + 1e-9);
        const side = (KEPT_SIDE * scale) / at;
        const first = Math.round(on * scale - size / 2);
        expect(Number.isInteger(side)).toBe(true);
        for (const i of [0, size >> 1, size - 1]) {
          const sample = ((first + i + 0.5) * KEPT_SIDE) / side;
          expect(Math.abs(sample - worldAt(on, size, scale, i) * at)).toBeLessThan(0.02);
        }
      }
});

const clipped = (a: number, size: number) => Math.max(0, Math.min(size, a + KEPT_SIDE) - Math.max(0, a));

test("the fallback covers every missing pixel once and no finished tile, even with holes and clipped edges", () => {
  const [w, h] = [389, 493];
  // Every arrangement of a 3 by 3 view, including layer zero and a wholly offscreen border.
  for (const [x, y] of [
    [-197, -55],
    [-KEPT_SIDE, -KEPT_SIDE],
    [0, 0],
  ] as const)
    for (let mask = 0; mask < 512; mask++) {
      const tiles = Int16Array.from({ length: 9 }, (_, i) => (mask & (1 << i) ? -1 : i));
      const gaps = tileGaps(tiles, 3, x, y, w, h);
      let missing = 0;
      for (let i = 0; i < tiles.length; i++) {
        const left = x + (i % 3) * KEPT_SIDE;
        const top = y + Math.floor(i / 3) * KEPT_SIDE;
        const area = tiles[i] === -1 ? clipped(left, w) * clipped(top, h) : 0;
        missing += area;
        let painted = 0;
        for (const r of gaps) painted += clipped(left - r.x, r.w) * clipped(top - r.y, r.h);
        expect(painted).toBe(area);
      }
      expect(gaps.reduce((sum, r) => sum + r.w * r.h, 0)).toBe(missing);
    }
});

test("a fresh zoom fills the remaining rows in at most two draws and a side exposed by panning in one", () => {
  const tiles = new Int16Array(35).fill(-1);
  const gaps = () => tileGaps(tiles, 7, -168, -144, 1440, 900);
  for (let i = 0; i < tiles.length; i++) {
    expect(gaps().length).toBeLessThanOrEqual(2);
    tiles[i] = i;
  }
  expect(gaps()).toEqual([]);
  for (let i = 0; i < tiles.length; i += 7) tiles[i] = -1;
  expect(gaps()).toEqual([{ x: 0, y: 0, w: KEPT_SIDE - 168, h: 900 }]);
});

test("when zooming out, the fallback covers just the new strips of the smaller tiles", () => {
  const index = Int16Array.of(0, 1, -1, 2, 3, -1, -1, -1, -1);
  for (let scale = 8; scale < 16; scale++) {
    const side = (KEPT_SIDE * scale) / terrainScale(1440, 900, scale);
    const w = 3 * side - 40;
    const h = 3 * side - 72;
    expect(tileGaps(index, 3, -15, -32, w, h, side)).toEqual([
      { x: 2 * side - 15, y: 0, w: side - 25, h: 2 * side - 32 },
      { x: 0, y: 2 * side - 32, w, h: side - 40 },
    ]);
  }
});

test("a 4K screen stays inside 256 layers even when the walking view would exceed the limit", () => {
  expect(terrainScale(3840, 2160, 8)).toBe(8);
  for (const scale of [8, 9, 10, 11, 12, 13, 14, 15, 16, 32])
    for (const [w, h] of [
      [1440, 900],
      [2560, 1440],
      [3440, 1440],
      [3840, 2160],
    ] as const) {
      const at = terrainScale(w, h, scale);
      for (let d = 0; d < KEPT_SIDE; d++) {
        const x = onTiles(1234.5 + d / scale, w, scale);
        const y = onTiles(2345.25 - d / scale, h, scale);
        const [x0, x1] = keptSpan(x, w, scale, at);
        const [y0, y1] = keptSpan(y, h, scale, at);
        const ring = at === scale || scale > 16 ? 2 : 0;
        expect((x1 - x0 + 1 + ring) * (y1 - y0 + 1 + ring)).toBeLessThanOrEqual(256);
      }
    }
});

/** The tiles a frame may make, frame after frame `gaps` ms apart at zoom `scales[k]` (or the last given), each making all it may of `needed`. */
function frames(gaps: readonly number[], needed = 99, most = 12, scales: readonly number[] = [24]): number[] {
  const rate = new TileRate();
  let now = 5000;
  return gaps.map((gap, k) => {
    now += gap;
    const n = rate.allow(now, most, scales[Math.min(k, scales.length - 1)] ?? 24);
    for (let t = 0; t < Math.min(n, needed); t++) rate.made();
    return n;
  });
}

const steady = [17, 17, 17, 16, 17, 17, 17, 17, 17, 17];

test("a step's first frame makes 4 tiles, and each frame on time one more, up to the most", () => {
  expect(frames(steady)).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12, 12]);
  // A step's 15 tiles in three frames, none of them long.
  expect(frames([17, 17, 17]).reduce((a, n) => a + n, 0)).toBe(15);
});

test("a late frame drops the tiles to one a frame, and each frame on time that made its share gives one more", () => {
  expect(frames([...steady, 90, 17, 17, 17, 40, 17]).slice(10)).toEqual([1, 2, 3, 4, 1, 2]);
});

test("a step starts from the share the card last kept up with when that is fewer than 4, and its own late interval says nothing", () => {
  const scales = [...steady.map(() => 24), 24, 24, 32];
  expect(frames([...steady, 90, 17, 200], 99, 12, scales).slice(10)).toEqual([1, 2, 2]);
  expect(frames([...steady, 200], 99, 12, [...steady.map(() => 24), 32]).at(-1)).toBe(4);
});

test("frames that needed fewer tiles than they may make do not raise the share, and a page back from out of view says nothing", () => {
  expect(frames([...steady, 90, 17, 17, 17], 0).slice(10)).toEqual([1, 1, 1, 1]);
  expect(frames([...steady, 5000, 17]).slice(10)).toEqual([12, 12]);
});

test("late is judged by the screen these frames come at: a slow screen's even frames are on time", () => {
  expect(frames([40, 40, 40, 40, 40, 40, 40])).toEqual([4, 5, 6, 7, 8, 9, 10]);
});

test("below 16 pixels a tile no more than its own most", () => {
  expect(frames([17, 17, 17], 99, 3)).toEqual([3, 3, 3]);
});

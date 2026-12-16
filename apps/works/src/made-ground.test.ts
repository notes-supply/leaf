import { expect, test } from "bun:test";

import { LAND, type Plot } from "@sequoia-leaf/factory";
import { must } from "@sequoia-leaf/kit/util.ts";

import type { Box } from "./ground-source.ts";
import { floorRects, handsNow, nextAhead, partsIn, readBy } from "./made-ground.ts";

test("the floor follows a clearing and puts back a refused plot", () => {
  const first = must(LAND.plots[0]).plot;
  const second = must(LAND.plots[1]).plot;
  const both = { yard: { land: LAND }, signs: [], owned: LAND.plots.map((_, i) => i < 2) };
  const one = { ...both, owned: LAND.plots.map((_, i) => i === 0) };
  const clearing = new Map<Plot, boolean>();
  const full = handsNow(both, clearing);
  expect(full.cleared(0)).toBe(true);
  clearing.set(first, true);
  clearing.set(second, true);
  expect(handsNow(both, clearing).clearing).toEqual([0, 1]);
  const left = handsNow(one, clearing);
  expect(left.clearing).toEqual([0]);
  expect(left.whose).not.toBe(full.whose);
  expect(clearing.has(second)).toBe(false);
  expect(left.cleared(0)).toBe(false);
  clearing.clear();
  expect(handsNow(one, clearing).cleared(0)).toBe(true);
  expect(handsNow(one, clearing).cleared(1)).toBe(false);
  expect(handsNow(both, clearing).whose).toBe(full.whose);
});

const f = Math.fround;
/** The art pixel the floor's shaders give a frame's pixel `i` along one side (`ART_HERE`), in the card's 32-bit floats. */
const artAt = (corner: number, i: number, scale: number, origin: number): number =>
  Math.floor(f(f(corner) + f(f(f(i + 0.5) / f(scale)) + f(origin))));

/** The views along a sweep of the camera across the guild's land, at each zoom and each fraction of an art pixel the camera can stand at, with the art pixels they miss among the parts `choose` makes. */
function missed(choose: (view: Box, bounds: Box) => Box[]): number {
  const bounds = { x: -56, y: -88, w: 2416, h: 1872 };
  let misses = 0;
  for (const scale of [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 16])
    for (const [w, h] of [
      [1600, 1000],
      [1599, 953],
      [3440, 1440],
      [1236, 2745],
    ] as const)
      // The picture's origin is whole screen pixels short of an art pixel (`resolution.offset`).
      for (let k = 0; k < Math.max(1, Math.ceil(scale - 1)); k++)
        for (let c = -400; c < 2500; c += 7) {
          const origin = k / scale;
          const view = { x: c, y: c - 300, w: w / scale, h: h / scale };
          const parts = choose(view, bounds);
          const covers = (lo: number, hi: number, at: (p: Box) => [number, number]): boolean =>
            lo > hi || (parts.some((p) => at(p)[0] <= lo) && parts.some((p) => at(p)[0] + at(p)[1] > hi));
          const x = [artAt(view.x, 0, scale, origin), artAt(view.x, w - 1, scale, origin)] as const;
          const y = [artAt(view.y, 0, scale, origin), artAt(view.y, h - 1, scale, origin)] as const;
          const xs = [Math.max(x[0], bounds.x), Math.min(x[1], bounds.x + bounds.w - 1)] as const;
          const ys = [Math.max(y[0], bounds.y), Math.min(y[1], bounds.y + bounds.h - 1)] as const;
          if (xs[0] > xs[1] || ys[0] > ys[1]) continue;
          if (!covers(...xs, (p) => [p.x, p.w]) || !covers(...ys, (p) => [p.y, p.h])) misses++;
        }
  return misses;
}

test("the parts made for a view hold every art pixel of the ground its frame reads, at every zoom and fraction of the camera", () => {
  expect(missed((view, bounds) => partsIn(readBy(view), bounds))).toBe(0);
  // The view alone misses the art pixel past its edge that the camera's fraction reads: the sweep finds it.
  expect(missed(partsIn)).toBeGreaterThan(0);
});

test("the first floor draws together and a new view never paints over finished parts", () => {
  const bounds = { x: -9, y: -3, w: 31, h: 14 };
  const parts = partsIn(bounds, bounds, 4);
  expect(floorRects(parts)).toEqual([bounds]);
  const pixels = (boxes: readonly Box[]) => {
    const hits = new Uint8Array(bounds.w * bounds.h);
    for (const p of boxes)
      for (let y = p.y; y < p.y + p.h; y++)
        for (let x = p.x; x < p.x + p.w; x++) {
          const i = (y - bounds.y) * bounds.w + x - bounds.x;
          hits[i] = (hits[i] ?? 0) + 1;
        }
    return hits;
  };
  const fresh = parts.filter((p) => p.x < 0 || p.y > 5 || p.x > 16);
  expect(pixels(floorRects(fresh))).toEqual(pixels(fresh));
});

test("nextAhead picks one nearest part inside the one-cell margin and skips land outside the ring", () => {
  const bounds = { x: 0, y: 0, w: 4352, h: 4352 }; // 17x17 = 289 parts (estate-sized)
  const view = readBy({ x: 2000, y: 2000, w: 384, h: 191 });
  const seen = partsIn(view, bounds);
  const key = (p: Box): string => `${p.x},${p.y}`;
  const done = new Set(seen.map(key));
  const ring = { x: view.x - 256, y: view.y - 256, w: view.w + 512, h: view.h + 512 };
  const expectedMargin = partsIn(ring, bounds).filter((p) => !done.has(key(p)));

  const picked: Box[] = [];
  for (;;) {
    const next = nextAhead(view, bounds, (p) => !done.has(key(p)));
    if (next === null) break;
    expect(done.has(key(next))).toBe(false);
    done.add(key(next));
    picked.push(next);
  }
  expect(picked.length).toBe(expectedMargin.length);
  expect(done.size).toBe(seen.length + expectedMargin.length);
  expect(done.size).toBeLessThan(289);
  const [cx, cy] = [view.x + view.w / 2, view.y + view.h / 2];
  const dist = (p: Box): number => Math.hypot(p.x + p.w / 2 - cx, p.y + p.h / 2 - cy);
  for (let i = 1; i < picked.length; i++) {
    const prev = picked[i - 1];
    const cur = picked[i];
    if (prev && cur) expect(dist(cur)).toBeGreaterThanOrEqual(dist(prev) - 1e-9);
  }
});

test("nextAhead clamps at ground edges and skips disjoint views", () => {
  const bounds = { x: -56, y: -88, w: 2416, h: 1872 };
  const corner = readBy({ x: -56, y: -88, w: 100, h: 100 });
  const key = (p: Box): string => `${p.x},${p.y}`;
  const done = new Set(partsIn(corner, bounds).map(key));
  const picked: Box[] = [];
  for (;;) {
    const next = nextAhead(corner, bounds, (p) => !done.has(key(p)));
    if (next === null) break;
    done.add(key(next));
    picked.push(next);
  }
  // Top-left corner has only 3 adjacent margin cells (east, south, south-east).
  expect(picked.length).toBe(3);
  for (const p of picked) {
    expect(p.x).toBeGreaterThanOrEqual(bounds.x);
    expect(p.y).toBeGreaterThanOrEqual(bounds.y);
  }
  expect(nextAhead({ x: 5000, y: 5000, w: 200, h: 200 }, bounds, () => true)).toBeNull();
});

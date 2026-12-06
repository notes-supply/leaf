/**
 * A way measured once (`measure`, `pointOn`): every point on it where walking the way step by step
 * puts it (the walk `pointAlong` took before it was measured), the step it is on, and its ends
 * exactly its first and last points.
 */
import { describe, expect, test } from "bun:test";

import { measure, pointAlong, pointOn } from "../src/index.ts";

type At = { readonly x: number; readonly y: number };

/** The point `t` along a way, walked step by step from its first point. */
function walked(way: readonly At[], t: number): At & { k: number } {
  const first = way[0] ?? { x: 0, y: 0 };
  let length = 0;
  for (let k = 1; k < way.length; k++)
    length += Math.hypot((way[k]?.x ?? 0) - (way[k - 1]?.x ?? 0), (way[k]?.y ?? 0) - (way[k - 1]?.y ?? 0));
  let left = Math.min(1, Math.max(0, t)) * length;
  for (let k = 1; k < way.length; k++) {
    const [p, q] = [way[k - 1] ?? first, way[k] ?? first];
    const step = Math.hypot(q.x - p.x, q.y - p.y);
    if (left <= step && step > 0)
      return { x: p.x + ((q.x - p.x) * left) / step, y: p.y + ((q.y - p.y) * left) / step, k };
    left -= step;
  }
  return { ...(way.at(-1) ?? first), k: way.length - 1 };
}

/** A winding way of `n` points at fractions of tiles, the same every run. */
function winding(n: number): At[] {
  const way: At[] = [{ x: 100.5, y: 200.25 }];
  for (let k = 1; k < n; k++) {
    const last = way[k - 1] ?? { x: 0, y: 0 };
    const a = Math.sin(k * 0.7) * 2 + Math.cos(k * 0.13);
    way.push({ x: last.x + Math.cos(a) * (1 + (k % 5) * 0.37), y: last.y + Math.sin(a) * (1 + (k % 3) * 0.29) });
  }
  return way;
}

describe("a way measured once", () => {
  test("has every point where walking it puts it, on the same step", () => {
    const way = winding(2_178);
    const m = measure(way);
    for (let n = 0; n <= 4_000; n++) {
      const t = n / 4_000;
      const [on, walk] = [pointOn(m, t), walked(way, t)];
      expect(Math.abs(on.x - walk.x) + Math.abs(on.y - walk.y)).toBeLessThan(1e-9);
      expect(on.k).toBe(walk.k);
    }
  });

  test("ends on its first and last points exactly, before and past them too", () => {
    const way = winding(50);
    const m = measure(way);
    for (const t of [-1, 0]) expect(JSON.stringify(pointAlong(way, t))).toBe(JSON.stringify(way[0]));
    for (const t of [1, 2]) expect(JSON.stringify(pointAlong(way, t))).toBe(JSON.stringify(way.at(-1)));
    expect(pointOn(m, 1).k).toBe(49);
    expect(pointOn(m, 0).k).toBe(1);
  });

  test("goes over a point given twice, and a way of one point is that point", () => {
    const way = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 4 },
    ];
    expect(pointOn(measure(way), 0.75)).toEqual({ x: 4, y: 2, k: 3 });
    expect(pointAlong([{ x: 3, y: 5 }], 0.5)).toEqual({ x: 3, y: 5 });
  });
});

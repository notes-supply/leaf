import { describe, expect, test } from "bun:test";
/**
 * The rivers and lakes of the test region, and whether its places can be walked to: what the land's
 * waters promise (`waters.ts`), held for the seed in use. That their channels are water, shallows or
 * a bridge is looked for tile by tile along every river near the town, at the landing
 * (`seeds.landing.ts`): any change to it is caught here by the land's pin (`land.test.ts`).
 */

import { keptRegion, keptTown } from "../src/cache.ts";
import { STARTER } from "../src/index.ts";
import { GRID } from "../src/waters.ts";
import { reachPoints, squareOf } from "./reaches.ts";

const game = STARTER;
const region = keptRegion(game, 7);
keptTown(game, region, 0);
const { land, layout } = region;
const { waters } = land;
const p = waters.points;
const parts = land.parts;

/** A reach's points, as places. */
const pointsOf = (r: { first: number; end: number }): ReturnType<typeof reachPoints> => reachPoints(p, r);

describe("the rivers", () => {
  test("never rise: along each, the water's level falls or stays", () => {
    for (const reach of waters.reaches) {
      const points = pointsOf(reach);
      for (let k = 1; k < points.length; k++)
        expect(points[k]?.level ?? 0).toBeLessThanOrEqual((points[k - 1]?.level ?? 0) + 1e-12);
    }
  });

  test("each ends in a lake or the sea: every reach runs on into another, or into a lake's square or the sea's, and none goes round in a loop", () => {
    const starts = new Map(waters.reaches.map((r, n) => [`${p.x[r.first]},${p.y[r.first]}`, n]));
    for (const first of waters.reaches) {
      let reach = first;
      for (let hops = 0; ; hops++) {
        expect(hops).toBeLessThan(waters.reaches.length);
        const end = reach.end - 1;
        const [x, y] = [p.x[end] ?? 0, p.y[end] ?? 0];
        const square = squareOf(x, y);
        const ends = (waters.height[square] ?? 0) < 0 || (waters.lakeOf[square] ?? -1) >= 0;
        const next = starts.get(`${x},${y}`);
        if (ends || next === undefined) {
          expect(ends).toBe(true);
          break;
        }
        reach = waters.reaches[next] ?? reach;
      }
    }
  });

  test("none runs straight for long: over any 300 tiles of a reach it wanders more than 5 tiles from the line between its ends", () => {
    let windows = 0;
    for (const reach of waters.reaches) {
      const points = pointsOf(reach);
      for (let a = 0; a < points.length; a += 3) {
        const pa = points[a];
        if (pa === undefined) continue;
        let b = a + 1;
        while (b < points.length && Math.hypot((points[b]?.x ?? 0) - pa.x, (points[b]?.y ?? 0) - pa.y) < 300) b++;
        const pb = points[b];
        if (pb === undefined) break;
        const [vx, vy] = [pb.x - pa.x, pb.y - pa.y];
        const long = Math.hypot(vx, vy);
        let most = 0;
        for (let k = a + 1; k < b; k++) {
          const q = points[k];
          if (q !== undefined) most = Math.max(most, Math.abs((q.x - pa.x) * vy - (q.y - pa.y) * vx) / long);
        }
        expect(most).toBeGreaterThan(5);
        windows++;
      }
    }
    expect(windows).toBeGreaterThan(100);
  });
});

describe("the lakes", () => {
  test("lie in hollows: each lake's level is above the broad height of every square of it", () => {
    for (let i = 0; i < GRID * GRID; i++) {
      const lake = waters.lakeOf[i] ?? -1;
      if (lake >= 0) expect(waters.lakes[lake] ?? 0).toBeGreaterThan(waters.height[i] ?? 0);
    }
  });
});

/** Whether a figure may walk on a tile, as far as the land goes: not deep water, not a rock face. Trunks stand far enough apart to pass between. */
const walkable = (x: number, y: number): boolean => {
  const g = land.at(x, y);
  return g !== parts.water && g !== parts.face;
};

/** Whether one tile can be walked to from another, within a box round both. */
function reaches(from: { x: number; y: number }, to: { x: number; y: number }, margin: number): boolean {
  const [x0, y0] = [Math.min(from.x, to.x) - margin, Math.min(from.y, to.y) - margin];
  const [w, h] = [Math.abs(from.x - to.x) + margin * 2, Math.abs(from.y - to.y) + margin * 2];
  const seen = new Uint8Array(w * h);
  const todo = [(from.y - y0) * w + (from.x - x0)];
  seen[todo[0] ?? 0] = 1;
  const goal = (to.y - y0) * w + (to.x - x0);
  for (let k = 0; k < todo.length; k++) {
    const at = todo[k] ?? 0;
    if (at === goal) return true;
    const [lx, ly] = [at % w, Math.floor(at / w)];
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const [nx, ny] = [lx + dx, ly + dy];
      const n = ny * w + nx;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen[n] === 1 || !walkable(x0 + nx, y0 + ny)) continue;
      seen[n] = 1;
      todo.push(n);
    }
  }
  return false;
}

describe("walking", () => {
  test("every site is reachable on foot from the town: its gate from the nearest point of a road, and every road out of the metropolis from its square tile by tile", () => {
    // The roads out of the metropolis, from its square.
    for (const road of layout.roads.filter((r) => r.from === 0))
      road.points.slice(0, 60).forEach((a, k) => {
        const b = road.points[k + 1];
        if (b !== undefined) expect(reaches(a, b, 8)).toBe(true);
      });
    for (const site of layout.homes(0, 18)) {
      const mid = site.gate ?? { x: site.x + site.w / 2, y: site.y + site.h / 2 };
      expect(walkable(mid.x, mid.y)).toBe(true);
      const nearest = layout.roads
        .flatMap((r) => r.points)
        .reduce((best, q) =>
          Math.hypot(q.x - mid.x, q.y - mid.y) < Math.hypot(best.x - mid.x, best.y - mid.y) ? q : best,
        );
      expect(reaches(mid, nearest, 24)).toBe(true);
    }
  });
});

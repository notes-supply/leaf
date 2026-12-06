/**
 * A map's zoom as pixel art: every step a whole number of the screen's pixels to each of its picture's
 * (a texel of the far map or a tile of the land), the view's corner always on a whole pixel, a pinch's
 * factor taken as whole steps only, a step about a point keeping that point over the same tile, and a
 * box shown whole at the nearest step that holds it.
 */
import { describe, expect, test } from "bun:test";

import {
  corner,
  kept,
  LAND_LEVEL,
  LEVELS,
  type MapView,
  perTile,
  pinched,
  pixelOf,
  showing,
  stepped,
  tileAt,
} from "./zoom.ts";

const VIEW: MapView = { x: 32_735.37, y: 32_858.91, level: LAND_LEVEL, w: 1080, h: 2400 };
const TOWN = { x0: 30_000, y0: 30_000, x1: 36_000, y1: 35_000 };

describe("a map's zoom", () => {
  test("every step shows its picture at a whole number of pixels to each of its own, the far map's first, then the land's", () => {
    for (const l of LEVELS) expect(Number.isInteger(l.k)).toBe(true);
    expect(LEVELS.slice(0, LAND_LEVEL).every((l) => l.grain === 16)).toBe(true);
    expect(LEVELS.slice(LAND_LEVEL).every((l) => l.grain === 1 && l.k >= 2)).toBe(true);
    // Nearer at every step.
    for (let k = 1; k < LEVELS.length; k++)
      expect(perTile({ ...VIEW, level: k })).toBeGreaterThan(perTile({ ...VIEW, level: k - 1 }));
  });

  test("puts the view's corner, and the tile each pixel of its picture starts at, on a whole pixel", () => {
    for (let level = 0; level < LEVELS.length; level++) {
      const v = { ...VIEW, level };
      const c = corner(v);
      expect([Number.isInteger(c.x), Number.isInteger(c.y)]).toEqual([true, true]);
      const g = LEVELS[level]?.grain ?? 16;
      const start = 2000 * g;
      expect(pixelOf(v, start, start).x).toBe(start * perTile(v) - c.x);
      expect(Number.isInteger(start * perTile(v))).toBe(true);
    }
  });

  test("takes a pinch as whole steps, keeping the rest of its factor for the next", () => {
    const small = pinched(VIEW, 1, 1.2);
    expect(small).toEqual({ steps: 0, held: 1.2 });
    // From 2 pixels a tile: 3 is half again, 4 a third again: 2.4 gathered is both, and 1.2 over.
    const more = pinched(VIEW, small.held, 2);
    expect(more.steps).toBe(2);
    expect(more.held).toBeCloseTo(1.2, 5);
    expect(pinched(VIEW, 1, 1 / 5).steps).toBeLessThan(0);
  });

  test("stepped about a point keeps that point over the same tile, and never leaves the ladder or the town", () => {
    const before = tileAt(VIEW, 300, 700);
    const after = stepped(VIEW, 2, 300, 700, TOWN);
    const there = tileAt(after, 300, 700);
    expect(Math.abs(there.x - before.x)).toBeLessThan(1 / perTile(after) + 1e-9);
    expect(Math.abs(there.y - before.y)).toBeLessThan(1 / perTile(after) + 1e-9);
    expect(stepped(VIEW, 99, 0, 0, TOWN).level).toBe(LEVELS.length - 1);
    expect(kept({ ...VIEW, level: -4, x: 0 }, TOWN)).toMatchObject({ level: 0, x: TOWN.x0 });
  });

  test("shows a box whole at the nearest step that holds it, its middle in the middle", () => {
    const v = showing(VIEW, TOWN, TOWN);
    expect([v.x, v.y]).toEqual([33_000, 32_500]);
    expect(6000 * perTile(v)).toBeLessThanOrEqual(1080 * 0.8);
    expect(6000 * perTile({ ...v, level: v.level + 1 })).toBeGreaterThan(1080 * 0.8);
  });
});

/**
 * The way to the nearest place that is wanted (`wayToAny`: a lane or a road the trap can reach, `abroad.ts`):
 * led toward a place, it ends only on a place that is wanted, and gives that place; with none within its
 * reach, none, wherever it came.
 */
import { describe, expect, test } from "bun:test";

import { ALL_LAND, drain } from "@sequoia-leaf/country/figure/asking.ts";
import { type Place, type Solid, standOn } from "@sequoia-leaf/factory";

import { wayToAny } from "./way.ts";

const OPEN: Solid = { version: () => 0, at: () => null };
const from = { x: 102, y: 103 };
/** A lane far past where the search is led. */
const farEast = (p: Place): boolean => p.x >= 600;

describe("the way to the nearest place that is wanted", () => {
  test("led toward a place that is not wanted, it goes on past it and ends on one that is", () => {
    const way = drain(wayToAny(OPEN, ALL_LAND, from, { x: 400, y: 101 }, farEast, 20_000));
    const end = way.points.at(-1);
    expect(way.whole).toBe(true);
    expect(end !== undefined && farEast(end)).toBe(true);
  });

  test("with none wanted within its reach, there is none, though it came to where it was led", () => {
    const way = drain(wayToAny(OPEN, ALL_LAND, from, { x: 140, y: 101 }, () => false, 2000));
    expect(way).toEqual({ points: [], whole: false });
  });

  test("standing on a square that is wanted, off its wanted place, it goes onto that place", () => {
    const at = standOn(Math.floor(from.x / 8), Math.floor(from.y / 8));
    const wanted = (p: Place): boolean => p.x === at.x && p.y === at.y;
    const way = drain(wayToAny(OPEN, ALL_LAND, from, { x: 400, y: 101 }, wanted, 2000));
    expect(way).toEqual({ points: [from, at], whole: true });
  });
});

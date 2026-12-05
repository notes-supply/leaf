/**
 * A region's rivers read as places, for the tests (`waters.test.ts`, and at the landing): a reach's
 * points, and the square of the waters' grid a point is in.
 */
import type { Waters } from "../src/waters.ts";
import { CELL, GRID } from "../src/waters.ts";

/** A reach's points, as places. */
export const reachPoints = (
  p: Waters["points"],
  r: { first: number; end: number },
): { x: number; y: number; level: number; half: number }[] =>
  Array.from({ length: r.end - r.first }, (_, k) => ({
    x: p.x[r.first + k] ?? 0,
    y: p.y[r.first + k] ?? 0,
    level: p.level[r.first + k] ?? 0,
    half: p.half[r.first + k] ?? 0,
  }));

/** The square of the waters' grid a point is in. */
export const squareOf = (x: number, y: number): number => Math.floor(y / CELL) * GRID + Math.floor(x / CELL);

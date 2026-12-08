/**
 * A line as it is driven along (`unspiked`): a spike, a line that turns back on the line it went out on
 * (along it, or over one patch of road with it), is passed over; a bend, however sharp, whose two arms
 * part over other ground is kept, to be driven.
 */
import { describe, expect, test } from "bun:test";

import { unspiked } from "./lines.ts";

describe("a line as it is driven along", () => {
  test("out and back along itself, its tip is passed over: the way goes on from where it came back to", () => {
    const [a, b, tip, back, on] = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 34, y: 0 },
      { x: 12, y: 0.5 },
      { x: 12, y: 20 },
    ];
    expect(unspiked([a, b, tip, back, on])).toEqual([a, b, back, on]);
  });

  test("a spike over several points, out and back, is passed over whole", () => {
    const [a, b, c, tip, d, back, on] = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 20, y: 0 },
      { x: 30, y: 0 },
      { x: 20, y: 0.4 },
      { x: 9, y: 0.3 },
      { x: 9, y: 20 },
    ];
    expect(unspiked([a, b, c, tip, d, back, on])).toEqual([a, back, on]);
  });

  test("out and back three tiles aside, one patch of road, its tip is passed over", () => {
    const [a, tip, back, on] = [
      { x: 0, y: 0 },
      { x: 24, y: 0 },
      { x: 1, y: 3 },
      { x: 1, y: 30 },
    ];
    expect(unspiked([a, tip, back, on])).toEqual([a, back, on]);
  });

  test("a sharp bend whose arms part over other ground is kept, however sharp: a square with a road out each side", () => {
    const line = [
      { x: 0, y: 0 },
      { x: 40, y: 0 },
      { x: 5, y: 14 },
      { x: -30, y: 28 },
    ];
    expect(unspiked(line)).toEqual(line);
  });
});

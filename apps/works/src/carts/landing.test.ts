/**
 * A cart at a gate (`landing.ts`): the landing a step beyond it across the road; its crates hopping off
 * at the far gate and on at the near, one after another through its stand, and drawn loaded until the
 * last is off or from when the last is on; and a line of carts set back along the road a place each.
 */
import { describe, expect, test } from "bun:test";

import { CRATES, cratesAt, LANDING_BEYOND, landingBeside, LINE_GAP, lineAlong, loadedAt } from "./landing.ts";

/** A cart standing at (100, 200) heading east. */
const CART = { x: 100, y: 200, hx: 1, hy: 0 };

describe("a cart at a gate", () => {
  test("the landing is across the road on its right, a step beyond it", () => {
    // Heading east, its right is south on the page (y grows down).
    expect(landingBeside(CART)).toEqual({ x: 100, y: 200 + LANDING_BEYOND });
    // Heading north, its right is east.
    expect(landingBeside({ x: 100, y: 200, hx: 0, hy: -1 })).toEqual({ x: 100 + LANDING_BEYOND, y: 200 });
  });

  test("at the far gate its crates hop off one after another and wait on the landing; drawn loaded until the last is off", () => {
    expect(cratesAt(CART, 0, true)).toEqual([]);
    const counts = [0, 0.1, 0.35, 0.6, 0.9, 0.99].map((s) => cratesAt(CART, s, true).length);
    expect(counts).toEqual([0, 1, 2, 3, 3, 3]);
    // At the end of its stand all are on the landing, at rest on it side by side.
    const landing = landingBeside(CART);
    const rest = cratesAt(CART, 0.99, true);
    for (const c of rest) {
      expect(Math.abs(c.x - landing.x)).toBeLessThanOrEqual(6);
      expect(c.z).toBeCloseTo(landing.y + 1, 6);
    }
    expect(new Set(rest.map((c) => c.x)).size).toBe(CRATES);
    expect([0, 0.5, 0.6, 0.9].map((s) => loadedAt(s, true))).toEqual([true, true, false, false]);
  });

  test("at the near gate they wait on the landing and hop on one after another; drawn loaded once the last is on", () => {
    expect(cratesAt(CART, 0, false)).toHaveLength(CRATES);
    expect([0.2, 0.5, 0.79, 0.81].map((s) => cratesAt(CART, s, false).length)).toEqual([3, 2, 1, 0]);
    expect([0, 0.5, 0.79, 0.8, 0.99].map((s) => loadedAt(s, false))).toEqual([false, false, false, true, true]);
  });

  test("a crate in the air flies higher than either end", () => {
    const flying = cratesAt(CART, 0.05 + 0.125, true)[0];
    const resting = cratesAt(CART, 0.99, true)[0];
    expect(flying).toBeDefined();
    expect(resting).toBeDefined();
    // Half way over: higher (smaller y) above its ground than it is resting on the landing.
    expect((flying?.z ?? 0) - (flying?.y ?? 0)).toBeGreaterThan((resting?.z ?? 0) - (resting?.y ?? 0));
  });

  test("carts in line stand a place apart along the road, none on another's spot", () => {
    const length = 160;
    const places = [1, 2, 3, 4].map((b) => lineAlong(b, length) * length);
    expect(places).toEqual([1, 2, 3, 4].map((b) => b * LINE_GAP));
    expect(new Set(places).size).toBe(4);
    // Never past the far end.
    expect(lineAlong(100, 20)).toBe(1);
  });
});

/**
 * What a dock shows of its route's carts (`docking.ts`): its bell rings while a cart stands at the gate
 * for its end of the route (the rules' stand), and not otherwise; and what it lets go since it was last
 * looked at is what hops: none the first time or where it fills, the count where it empties.
 */
import { describe, expect, test } from "bun:test";

import { CART_STANDS, oneWay, routeOf, routeRound } from "@sequoia-leaf/factory";

import { goneSince, standing } from "./docking.ts";

/** A route of 160 tiles from an outpost's loading dock to the home's cart dock, one cart begun at tick 0 (with two, one stands at each end at once). */
const ROUTE = { ...routeOf({ id: 1, from: 7, load: 12, to: null, drop: 40, length: 160, since: 0 }), carts: 1 };

describe("a dock and its route's carts", () => {
  test("the cart dock's bell rings while a cart stands at the far gate, its load coming off; the loading dock's while one stands at the near gate", () => {
    const way = oneWay(ROUTE.length);
    const round = routeRound(ROUTE.length, ROUTE.carts);
    // Cart 0 reaches the far gate at its way's end and stands 50 ticks there.
    expect(standing(ROUTE, way - 1, false)).toBeNull();
    expect(standing(ROUTE, way + 10, false)).toBeCloseTo(10 / CART_STANDS, 6);
    expect(standing(ROUTE, way + 10, true)).toBeNull();
    // At the end of its round it stands at the near gate, its next load going on.
    expect(standing(ROUTE, round - CART_STANDS + 25, true)).toBeCloseTo(0.5, 6);
    // Before its carts begin none stands anywhere: the bells are still.
    const later = { ...ROUTE, since: 1_800 };
    expect([standing(later, 100, false), standing(later, 100, true)]).toEqual([null, null]);
  });

  test("what a dock lets go since it was last looked at: none the first time or as it fills, the count as it empties", () => {
    expect(goneSince("home:5", 0)).toBe(0);
    expect(goneSince("home:5", 120)).toBe(0);
    expect(goneSince("home:5", 200)).toBe(0);
    // A cart takes its load: all of it at once.
    expect(goneSince("home:5", 0)).toBe(200);
    // A cart dock hands on a few a frame.
    expect(goneSince("home:9", 200)).toBe(0);
    expect(goneSince("home:9", 197)).toBe(3);
    expect(goneSince("home:9", 197)).toBe(0);
    // Docks apart: each its own count.
    expect(goneSince("7:5", 50)).toBe(0);
  });
});

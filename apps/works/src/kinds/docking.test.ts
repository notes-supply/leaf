/**
 * What a dock shows of its route's carts (`docking.ts`): its bell rings while a cart stands at the gate
 * for its end of the route (the rules' stand), and not otherwise; and its burst is only ever a cart's
 * load: what a stand brought the cart dock as it is handed on, the loading dock's as a cart that stood
 * at its gate leaves with it; never a dock emptied with no cart, as by its route given up.
 */
import { describe, expect, test } from "bun:test";

import { CART_STANDS, oneWay, routeOf, routeRound } from "@sequoia-leaf/factory";

import { bursting, standing } from "./docking.ts";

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

  test("the loading dock bursts as a cart that stood at its gate leaves with its load; never as it empties with no cart, nor once its route is given up", () => {
    const round = routeRound(ROUTE.length, ROUTE.carts);
    // The cart's stand at the loading gate ends its round; it leaves with the load as it ends.
    expect(bursting("home:5", ROUTE, round - 40, 200, true)).toBe(0);
    expect(bursting("home:5", ROUTE, round + 1, 0, true)).toBe(200);
    // The dock empties at a moment no cart stood at its gate: no burst.
    expect(bursting("home:6", ROUTE, 60, 120, true)).toBe(0);
    expect(bursting("home:6", ROUTE, 61, 0, true)).toBe(0);
    // Its route given up: the dock empties with no cart, and shows nothing.
    expect(bursting("home:7", ROUTE, round - 40, 200, true)).toBe(0);
    expect(bursting("home:7", null, round + 1, 0, true)).toBe(0);
  });

  test("the cart dock bursts what a cart's stand at its gate brought it, as it hands it on, until it is all on the belt; nothing else", () => {
    const way = oneWay(ROUTE.length);
    // Empty before the cart comes; the cart stands and its load comes in; then it is handed on a few at a time, after the stand too.
    expect(bursting("home:9", ROUTE, way - 5, 0, false)).toBe(0);
    expect(bursting("home:9", ROUTE, way + 2, 120, false)).toBe(0);
    expect(bursting("home:9", ROUTE, way + 4, 112, false)).toBe(8);
    expect(bursting("home:9", ROUTE, way + 200, 3, false)).toBe(109);
    expect(bursting("home:9", ROUTE, way + 201, 0, false)).toBe(3);
    // Holding things no stand brought (as the page opens on it): handing them on is no burst.
    expect(bursting("home:10", ROUTE, 30, 80, false)).toBe(0);
    expect(bursting("home:10", ROUTE, 31, 72, false)).toBe(0);
    // Its route given up mid-load: what is left goes with no cart, and shows nothing.
    expect(bursting("home:11", ROUTE, way + 2, 120, false)).toBe(0);
    expect(bursting("home:11", ROUTE, way + 3, 150, false)).toBe(0);
    expect(bursting("home:11", null, way + 4, 0, false)).toBe(0);
  });
});

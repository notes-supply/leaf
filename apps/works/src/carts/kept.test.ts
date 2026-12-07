/**
 * Where a route's way may lie before the page has it whole (`kept.ts`, `wayMayLie`): only ever more
 * than the way, never less. For every kind of site a home or an outpost may stand on (home sites of
 * the capital and of other towns, and the capital's second-kind sites, each meeting its own town as
 * far out as one may lie), every route between two of them has every point of its way inside the box
 * it was asked by; and the box the way is kept with is its own points' and no more.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { legsOf, routeLegs } from "@sequoia-leaf/country";

import { routeCountry } from "../../test/route-country.ts";
import { type Box, forgetWays, takeWay, wayMayLie, wayOf } from "./kept.ts";

afterEach(forgetWays);

/** Whether a point (in tiles) lies in a box. */
const inside = (b: Box, p: { readonly x: number; readonly y: number }): boolean =>
  p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1;

describe("where a route's way may lie", () => {
  test("for every kind of site a home or an outpost stands on, a route's way lies inside the box it was asked by", () => {
    const rc = routeCountry();
    rc.addFar();
    const plan = rc.region.layout;
    const sites = Object.entries({
      "the capital's home site": rc.home,
      "the other town's home site": rc.away,
      "the third town's home site": rc.far,
      "a second-kind site meeting the capital": rc.seconds.capital,
      "a second-kind site meeting the other town": rc.seconds.away,
      "a second-kind site meeting the third town": rc.seconds.far,
    });
    const routes: string[] = [];
    for (const [a, from] of sites)
      for (const [b, to] of sites) {
        const [legs, said] = [routeLegs(plan, from, to), legsOf(plan, from, to)];
        if (from === to || legs === null || said === null) continue;
        const route = `${a} to ${b}`;
        const asked = wayMayLie(plan, from, to, said.towns);
        const points = [...legs.out, ...legs.roads, ...legs.in];
        expect({ route, outside: points.filter((p) => !inside(asked, p)) }).toEqual({ route, outside: [] });
        // The box the way is kept with: every point of it, both ends' doors among them, and inside the one it was asked by.
        takeWay(from, to);
        const box = wayOf(rc.region, from, to, said.towns, 0)?.box;
        if (box === undefined) throw new Error(`no way kept for ${route}`);
        expect(points.every((p) => inside(box, p))).toBe(true);
        expect([box.x0 >= asked.x0, box.y0 >= asked.y0, box.x1 <= asked.x1, box.y1 <= asked.y1]).toEqual([
          true,
          true,
          true,
          true,
        ]);
        routes.push(route);
      }
    // Every pair of the six: none left out for want of a way.
    expect(routes).toHaveLength(30);
  });
});

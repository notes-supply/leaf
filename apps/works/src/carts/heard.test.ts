/**
 * The routes the marks say (`heard.ts`): each route of a claim's mark, its legs and towns where Leaf
 * has sent them and adding up, none of a mark of anything else or a route that does not read; and
 * the same list again while the marks are the same.
 */
import { describe, expect, test } from "bun:test";

import type { Mark } from "@sequoia-leaf/kit/country.ts";

import { heardRoutes, routesOf } from "./heard.ts";

const mark = (site: number, routes: unknown[], key = `site:${site}`): Mark => ({
  key,
  x: 0,
  y: 0,
  body: { site, kind: "home", owner: "p", name: "Quillon", land: "l", routes },
});

describe("the routes the marks say", () => {
  test("each of a claim's mark, with its legs and towns where they add up; none of anything else", () => {
    const routes = routesOf(
      mark(7, [
        { to: 9, length: 100, carts: 3, since: 5, legs: [10, 80, 10], towns: [0, 2] },
        { to: 11, length: 100, carts: 2, since: 5 },
        { to: 12, length: 100, carts: 2, since: 5, legs: [10, 80, 11], towns: [0, 2] },
        { to: 13, length: 100, carts: 0, since: 5 },
        { to: "x", length: 100, carts: 2, since: 5 },
      ]),
    );
    expect(routes.map((r) => [r.from, r.to, r.owner, r.carts, r.legs, r.towns])).toEqual([
      [7, 9, "Quillon", 3, [10, 80, 10], [0, 2]],
      [7, 11, "Quillon", 2, null, null],
      [7, 12, "Quillon", 2, null, [0, 2]],
    ]);
    expect(routesOf(mark(7, [{ to: 9, length: 100, carts: 3, since: 5 }], "other:7"))).toEqual([]);
  });

  test("the same list while every mark is the one it was, and a new one once one changes", () => {
    const marks = new Map([["site:1", mark(1, [{ to: 2, length: 50, carts: 1, since: 0 }])]]);
    const first = heardRoutes(marks);
    expect(first.map((r) => r.to)).toEqual([2]);
    expect(heardRoutes(marks)).toBe(first);
    marks.set("site:1", mark(1, [{ to: 3, length: 50, carts: 1, since: 0 }]));
    const after = heardRoutes(marks);
    expect(after).not.toBe(first);
    expect(after.map((r) => r.to)).toEqual([3]);
    marks.delete("site:1");
    expect(heardRoutes(marks)).toEqual([]);
  });
});

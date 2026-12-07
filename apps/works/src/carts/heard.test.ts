/**
 * The routes the page knows (`heard.ts`): Leaf's list read as it is sent, asked for at first and a
 * minute after each asking with the tag held (`304` keeps the list, `404` while the country is shut
 * empties it), never two askings at once; your own routes from your state, on Leaf's clock; and the
 * two joined, yours in the list's place, the same list while nothing changed.
 */
import { describe, expect, test } from "bun:test";

import {
  ASK_EVERY_MS,
  homeRoutes,
  type KnownRoute,
  knownRoutes,
  type ListNet,
  ownRoutes,
  readList,
  RouteList,
} from "./heard.ts";

const listed = (from: number, to: number, carts = 2, route = 0, owner = "p"): Record<string, unknown> => ({
  route,
  from,
  to,
  length: 100,
  legs: [10, 80, 10],
  towns: [0, 2],
  carts,
  since: 5,
  owner,
  name: "Quillon",
});

/** Leaf answering the list from a queue of answers, writing down each asking and the tag it held. */
function leaf(answers: (() => Response)[]): { net: ListNet; asked: (string | null)[] } {
  const asked: (string | null)[] = [];
  return {
    asked,
    net: {
      get: (_path, tag) => {
        asked.push(tag);
        const next = answers.shift();
        return next === undefined ? Promise.reject(new Error("no answer")) : Promise.resolve(next());
      },
    },
  };
}
/** Lets the page's promises run. */
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

describe("Leaf's list of routes", () => {
  test("is read as it is sent: each route that reads, with its legs and towns where they add up, its owner's name", () => {
    const list = readList({
      tag: "abc",
      routes: [
        listed(7, 9),
        { ...listed(7, 11), legs: [10, 80, 11] },
        { ...listed(7, 12), carts: 0 },
        { ...listed(7, 13), from: "x" },
      ],
    });
    expect(list?.tag).toBe("abc");
    expect(list?.routes.map((r) => [r.from, r.to, r.owner, r.carts, r.legs, r.towns])).toEqual([
      [7, 9, "Quillon", 2, [10, 80, 10], [0, 2]],
      [7, 11, "Quillon", 2, null, [0, 2]],
    ]);
    expect(readList({ routes: [] })).toBeNull();
  });

  test("is asked for at first, then a minute after each asking with the tag held, one asking at a time", async () => {
    const list = new RouteList();
    const { net, asked } = leaf([
      () => Response.json({ tag: "t1", routes: [listed(1, 2)] }),
      () => new Response(null, { status: 304 }),
      () => Response.json({ tag: "t2", routes: [listed(1, 2), listed(3, 4)] }),
      () => Response.json({ code: "country_shut" }, { status: 404 }),
    ]);
    list.step(net, 0);
    // Asked again before its answer, or before a minute is up: not asked.
    list.step(net, 10);
    await settle();
    list.step(net, ASK_EVERY_MS - 1);
    expect([asked, list.listed.map((r) => r.to)]).toEqual([[null], [2]]);
    // A minute on, with the tag held: 304, the list as it was.
    list.step(net, ASK_EVERY_MS);
    await settle();
    const kept = list.listed;
    expect([asked, kept.map((r) => r.to)]).toEqual([[null, "t1"], [2]]);
    // A minute on again: a route more.
    list.step(net, 2 * ASK_EVERY_MS);
    await settle();
    expect([asked.at(-1), list.listed.map((r) => r.to)]).toEqual(["t1", [2, 4]]);
    // Shut: none.
    list.step(net, 3 * ASK_EVERY_MS);
    await settle();
    expect([asked.at(-1), list.listed]).toEqual(["t2", []]);
    expect(list.counts).toEqual({ asked: 4, changed: 2 });
  });

  test("an asking that fails keeps the list, and is asked again a minute later", async () => {
    const list = new RouteList();
    const { net, asked } = leaf([() => Response.json({ tag: "t1", routes: [listed(1, 2)] })]);
    list.step(net, 0);
    await settle();
    list.step(net, ASK_EVERY_MS);
    await settle();
    expect([asked.length, list.listed.map((r) => r.to)]).toEqual([2, [2]]);
  });
});

describe("your own routes", () => {
  const first = { from: null, to: 60, length: 100, carts: 2, since: 400 };
  const second = { from: 70, to: null, length: 90, carts: 1, since: 0 };
  const home = { homeSite: 50, tick: 1_000, routes: [first] };
  const me = { player: "me", name: "You" };

  test("are between their docks' sites (your home's for none), numbered as Leaf numbers them, their start on Leaf's clock", () => {
    expect(ownRoutes(home, 1_000_000, me)).toEqual([
      {
        owner: "You",
        player: "me",
        route: 0,
        from: 50,
        to: 60,
        length: 100,
        carts: 2,
        since: 1_000_000 - 600 * 100,
        legs: null,
        towns: null,
      },
    ]);
    expect(ownRoutes({ ...home, homeSite: null }, 0, me)).toEqual([]);
  });

  test("are read from your home, never from the yard you stand in: in an outpost, a route's end with no site is still your home's", () => {
    // Standing in the outpost on site 70: the state's home holds the routes (an outpost's are its home's), the far map says the home's site.
    const state = { home: { tick: 1_000, routes: [first, second] }, world: { site: 70, tick: 1_000, routes: [] } };
    const routes = ownRoutes(homeRoutes(state, 50), 1_000_000, me);
    expect(routes.map((r) => [r.route, r.from, r.to])).toEqual([
      [0, 50, 60],
      [1, 70, 50],
    ]);
  });

  test("joined with the list by the route's identity: yours in its place, with its legs and towns, after it where it has none; the same list while nothing changed", () => {
    const list = readList({ tag: "t", routes: [listed(1, 2), listed(50, 60, 2, 0, "me")] })?.routes ?? [];
    const both = { ...home, routes: [first, second] };
    const known = knownRoutes(list, ownRoutes(both, 1e6, me));
    expect(known.map((r: KnownRoute) => [r.from, r.to, r.carts, r.legs, r.player, r.route])).toEqual([
      [1, 2, 2, [10, 80, 10], "p", 0],
      [50, 60, 2, [10, 80, 10], "me", 0],
      [70, 50, 1, null, "me", 1],
    ]);
    // A frame later, your starts worked out again a little on: the same list.
    expect(knownRoutes(list, ownRoutes(both, 1e6 + 40, me))).toBe(known);
    // A cart bought: yours from your state at once.
    const more = ownRoutes({ ...home, routes: [{ ...first, carts: 3 }, second] }, 1e6, me);
    expect(knownRoutes(list, more).find((r) => r.from === 50)?.carts).toBe(3);
  });

  test("two routes between the same two sites are two routes, each joined with its own listed row, none lost", () => {
    // Two docks of your home sending to the same outpost: two routes, as Leaf lists them.
    const twice = { ...home, routes: [first, { ...first, carts: 5, since: 600 }] };
    const list = readList({ tag: "t", routes: [listed(50, 60, 2, 0, "me"), listed(50, 60, 4, 1, "me")] })?.routes ?? [];
    const known = knownRoutes(list, ownRoutes(twice, 1e6, me));
    expect(known.map((r) => [r.route, r.from, r.to, r.carts])).toEqual([
      [0, 50, 60, 2],
      [1, 50, 60, 5],
    ]);
    // Before the list has them: both yours, both drawn.
    expect(knownRoutes([], ownRoutes(twice, 1e6, me)).map((r) => r.route)).toEqual([0, 1]);
  });
});

/**
 * The routes the page knows (`heard.ts`): Leaf's list read as it is sent, asked for at first and a
 * minute after each asking with the tag held (`304` keeps the list, `404` while the country is shut
 * empties it), never two askings at once; your own routes from your state, on Leaf's clock; and the
 * two joined, yours in the list's place, the same list while nothing changed.
 */
import { describe, expect, test } from "bun:test";

import { emptyYard, LAND, routeOf, routeSince, yardAt } from "@sequoia-leaf/factory";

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

/** A real home yard (the rules' own), its clock at tick 1,000 on Leaf's 1,000,000, and its routes; and a real outpost of it on site 70. */
function realHome(
  routes: readonly { from: number | null; to: number | null; length: number; carts: number; since: number }[],
) {
  const home = emptyYard(LAND);
  Object.assign(home, { tick: 1_000, at: 1_000_000 });
  for (const r of routes) home.routes.push({ ...routeOf({ ...r, load: 0, drop: 0 }), carts: r.carts });
  const outpost = { ...emptyYard(LAND), site: 70 };
  home.outposts.push(outpost);
  return { home, outpost };
}

describe("your own routes", () => {
  const first = { from: null, to: 60, length: 100, carts: 2, since: 400 };
  const second = { from: 70, to: null, length: 90, carts: 1, since: 0 };
  const me = { player: "me", name: "You" };
  const ofHome = (routes: (typeof first | typeof second)[]) => homeRoutes({ home: realHome(routes).home }, 50);

  test("are between their docks' sites (your home's for none), numbered as Leaf numbers them, their start on Leaf's clock", () => {
    expect(ownRoutes(ofHome([first]), me)).toEqual([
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
    expect(ownRoutes({ ...ofHome([first]), homeSite: null }, me)).toEqual([]);
  });

  test("are read from your home, never from the yard you stand in: at home and in an outpost, a route's end with no site is your home's", () => {
    const { home, outpost } = realHome([first, second]);
    // Standing at home (the yard's own site is none) and in the outpost on site 70 (that yard's site is 70): the same routes.
    for (const state of [
      { home, site: null },
      { home, site: 70 },
    ]) {
      const world = yardAt(state.home, state.site) ?? state.home;
      expect(world.site).toBe(state.site === null ? null : outpost.site);
      const routes = ownRoutes(homeRoutes(state, 50), me);
      expect(routes.map((r) => [r.route, r.from, r.to])).toEqual([
        [0, 50, 60],
        [1, 70, 50],
      ]);
    }
  });

  test("start where Leaf says, from the home's own clock, though the page's clock runs ahead of a yard catching up", () => {
    // Tick 1,000 at Leaf's 1,000,000, a route begun at tick 400: Leaf lists 940,000, whatever the page's clock says now.
    expect(ownRoutes(ofHome([first]), me)[0]?.since).toBe(routeSince({ at: 1_000_000, tick: 1_000 }, 400));
    expect(routeSince({ at: 1_000_000, tick: 1_000 }, 400)).toBe(940_000);
  });

  test("joined with the list by the route's identity: yours in its place, with its legs and towns, after it where it has none; the same list while nothing changed", () => {
    const list = readList({ tag: "t", routes: [listed(1, 2), listed(50, 60, 2, 0, "me")] })?.routes ?? [];
    const known = knownRoutes(list, ownRoutes(ofHome([first, second]), me));
    expect(known.map((r: KnownRoute) => [r.from, r.to, r.carts, r.legs, r.player, r.route])).toEqual([
      [1, 2, 2, [10, 80, 10], "p", 0],
      [50, 60, 2, [10, 80, 10], "me", 0],
      [70, 50, 1, null, "me", 1],
    ]);
    // A frame later, nothing changed: the same list.
    expect(knownRoutes(list, ownRoutes(ofHome([first, second]), me))).toBe(known);
    // A cart bought: yours from your state at once.
    const more = ownRoutes(ofHome([{ ...first, carts: 3 }, second]), me);
    expect(knownRoutes(list, more).find((r) => r.from === 50)?.carts).toBe(3);
  });

  test("two routes between the same two sites are two routes, each joined with its own listed row, none lost", () => {
    // Two docks of your home sending to the same outpost: two routes, as Leaf lists them.
    const twice = [first, { ...first, carts: 5, since: 600 }];
    const list = readList({ tag: "t", routes: [listed(50, 60, 2, 0, "me"), listed(50, 60, 4, 1, "me")] })?.routes ?? [];
    const known = knownRoutes(list, ownRoutes(ofHome(twice), me));
    expect(known.map((r) => [r.route, r.from, r.to, r.carts])).toEqual([
      [0, 50, 60, 2],
      [1, 50, 60, 5],
    ]);
    // Before the list has them: both yours, both drawn.
    expect(knownRoutes([], ownRoutes(ofHome(twice), me)).map((r) => r.route)).toEqual([0, 1]);
  });
});

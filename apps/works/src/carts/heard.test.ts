/**
 * The routes the page knows (`heard.ts`): Leaf's list read as it is sent, asked for at first and a
 * minute after each asking with the tag held (`304` keeps the list, `404` while the country is shut
 * empties it), never two askings at once; your own routes from your state, on Leaf's clock; and the
 * two joined, yours in the list's place, the same list while nothing changed.
 */
import { describe, expect, test } from "bun:test";

import { emptyYard, item, LAND, push, routeOf, routeSince, WAITING, yardAt } from "@sequoia-leaf/factory";

import {
  ASK_EVERY_MS,
  homeRoutes,
  type KnownRoute,
  knownRoutes,
  type ListNet,
  ownRoutes,
  readList,
  routeId,
  RouteList,
} from "./heard.ts";

/** A route as Leaf lists it, from site `from` to `to`, its loading dock on tile 1 of the yard on `from`; `more` changes any field. */
const listed = (from: number, to: number, more: Record<string, unknown> = {}): Record<string, unknown> => ({
  route: 0,
  dock: { site: from, tile: 1 },
  from,
  to,
  length: 100,
  legs: [10, 80, 10],
  towns: [0, 2],
  carts: 2,
  since: 5,
  owner: "p",
  name: "Quillon",
  ...more,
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
        listed(7, 11, { route: 4, legs: [10, 80, 11], dock: { site: null, tile: 4 } }),
        listed(7, 12, { carts: 0 }),
        listed(7, 13, { from: "x" }),
        listed(7, 14, { route: "x" }),
      ],
    });
    expect(list?.tag).toBe("abc");
    expect(list?.routes.map((r) => [r.from, r.to, r.owner, r.carts, r.legs, r.towns, routeId(r)])).toEqual([
      [7, 9, "Quillon", 2, [10, 80, 10], [0, 2], "p#0"],
      // Its own name, wherever it loads: a dock in the owner's home names nothing.
      [7, 11, "Quillon", 2, null, [0, 2], "p#4"],
      // A name that does not read: no identity, though the route is drawn.
      [7, 14, "Quillon", 2, [10, 80, 10], [0, 2], null],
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

/** Leaf's list of these routes, read. */
const list = (...routes: Record<string, unknown>[]): readonly KnownRoute[] =>
  readList({ tag: "t", routes })?.routes ?? [];
/** Yours ("me") as Leaf lists the first of them: your home's dock on tile 1, between your home's site 50 and 60. */
const firstListed = (more: Record<string, unknown> = {}) =>
  listed(50, 60, { owner: "me", dock: { site: null, tile: 1 }, ...more });

/** A real home yard (the rules' own), its clock at tick 1,000 on Leaf's 1,000,000, and its routes, each from its own loading dock (`load`); and a real outpost of it on site 70. */
function realHome(
  routes: readonly {
    id: number;
    from: number | null;
    load: number;
    to: number | null;
    length: number;
    carts: number;
    since: number;
  }[],
) {
  const home = emptyYard(LAND);
  Object.assign(home, { tick: 1_000, at: 1_000_000 });
  for (const r of routes) home.routes.push({ ...routeOf({ ...r, drop: 0 }), carts: r.carts });
  const outpost = { ...emptyYard(LAND), site: 70 };
  home.outposts.push(outpost);
  return { home, outpost };
}

describe("your own routes", () => {
  const first = { id: 0, from: null, load: 1, to: 60, length: 100, carts: 2, since: 400 };
  const second = { id: 1, from: 70, load: 2, to: null, length: 90, carts: 1, since: 0 };
  const me = { player: "me", name: "You" };
  const ofHome = (routes: (typeof first | typeof second)[], homeSite = 50) =>
    homeRoutes({ home: realHome(routes).home }, homeSite);
  const own = (routes: (typeof first | typeof second)[], homeSite = 50) => ownRoutes(ofHome(routes, homeSite), me);

  test("are each by its loading dock, between its docks' sites (your home's for none), numbered as Leaf numbers them now, their start on Leaf's clock", () => {
    expect(own([first])).toEqual({
      player: "me",
      routes: [
        {
          owner: "You",
          player: "me",
          dock: { site: null, tile: 1 },
          route: 0,
          from: 50,
          to: 60,
          length: 100,
          carts: 2,
          since: 1_000_000 - 600 * 100,
          legs: null,
          towns: null,
          loads: { cart: expect.any(Function), waiting: expect.any(Function) },
        },
      ],
    });
    // What it carries, as the home's route holds it: each cart's load and what waits for the next.
    const { home } = realHome([first]);
    const [r] = home.routes;
    if (r === undefined) throw new Error("no route");
    for (let k = 0; k < 7; k++) push(r, 1, item("plank"));
    for (let k = 0; k < 3; k++) push(r, WAITING, item("plank"));
    const loads = ownRoutes(homeRoutes({ home }, 50), me)?.routes[0]?.loads;
    expect([loads?.cart(0), loads?.cart(1), loads?.waiting()]).toEqual([7, 0, 3]);
    // No home site known: your routes not known, and Leaf's list drawn as it is, yours in it.
    expect(ownRoutes({ ...ofHome([first]), homeSite: null }, me)).toBeNull();
    const theirs = list(firstListed());
    expect(knownRoutes(theirs, null)).toBe(theirs);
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
      const routes = ownRoutes(homeRoutes(state, 50), me)?.routes ?? [];
      expect(routes.map((r) => [routeId(r), r.from, r.to])).toEqual([
        ["me#0", 50, 60],
        ["me#1", 70, 50],
      ]);
    }
  });

  test("start where Leaf says, from the home's own clock, though the page's clock runs ahead of a yard catching up", () => {
    // Tick 1,000 at Leaf's 1,000,000, a route begun at tick 400: Leaf lists 940,000, whatever the page's clock says now.
    expect(own([first])?.routes[0]?.since).toBe(routeSince({ at: 1_000_000, tick: 1_000 }, 400));
    expect(routeSince({ at: 1_000_000, tick: 1_000 }, 400)).toBe(940_000);
  });

  test("joined with the list by the route's name: yours in its place, with its legs and towns, after it where it has none; the same list while nothing changed", () => {
    const theirs = list(listed(1, 2), firstListed());
    const known = knownRoutes(theirs, own([first, second]));
    expect(known.map((r: KnownRoute) => [r.from, r.to, r.carts, r.legs, r.player])).toEqual([
      [1, 2, 2, [10, 80, 10], "p"],
      [50, 60, 2, [10, 80, 10], "me"],
      [70, 50, 1, null, "me"],
    ]);
    // A frame later, nothing changed: the same list.
    expect(knownRoutes(theirs, own([first, second]))).toBe(known);
    // A cart bought: yours from your state at once.
    expect(knownRoutes(theirs, own([{ ...first, carts: 3 }, second])).find((r) => r.from === 50)?.carts).toBe(3);
  });

  test("two routes between the same two sites are two routes, each joined with its own listed row, none lost", () => {
    // Two docks of your home sending to the same outpost: two routes, as Leaf lists them.
    const twice = [first, { ...first, id: 2, load: 3, carts: 5, since: 600 }];
    const theirs = list(firstListed(), firstListed({ route: 2, dock: { site: null, tile: 3 }, carts: 4 }));
    const known = knownRoutes(theirs, own(twice));
    expect(known.map((r) => [routeId(r), r.from, r.to, r.carts])).toEqual([
      ["me#0", 50, 60, 2],
      ["me#2", 50, 60, 5],
    ]);
    // Before the list has them: both yours, both drawn.
    expect(knownRoutes([], own(twice)).map((r) => routeId(r))).toEqual(["me#0", "me#2"]);
  });

  test("your home moved before the list is read again: the same route, its legs and towns not the old ends' but worked out again", () => {
    // Leaf listed it from your home on site 50, with its legs and towns from there; your home has since moved to site 51.
    const known = knownRoutes(list(firstListed()), own([first], 51));
    expect(known.map((r) => [routeId(r), r.from, r.to, r.length, r.legs, r.towns])).toEqual([
      ["me#0", 51, 60, 100, null, null],
    ]);
    // The same ends but another length (a road changed): not the list's legs either.
    expect(knownRoutes(list(firstListed({ length: 120, legs: [10, 100, 10] })), own([first]))[0]?.legs).toBeNull();
  });

  test("an earlier route ended before the list is read again: the later keeps its own carts, count and timetable, and the ended one is not drawn", () => {
    // Leaf listed both, named 0 and 1. Your state since: the first ended (its dock taken down); the second keeps its name, 1.
    const theirs = list(
      firstListed(),
      listed(70, 50, {
        owner: "me",
        route: 1,
        dock: { site: 70, tile: 2 },
        length: 90,
        legs: [5, 80, 5],
        towns: [2, 0],
        carts: 1,
        since: 900_000,
      }),
    );
    const known = knownRoutes(theirs, own([{ ...second, carts: 4 }]));
    expect(known.map((r) => [routeId(r), r.from, r.to, r.carts, r.since, r.legs, r.towns])).toEqual([
      ["me#1", 70, 50, 4, 900_000, [5, 80, 5], [2, 0]],
    ]);
  });

  test("carry your name; a listed name is kept where yours has none", () => {
    const theirs = list(firstListed({ name: "Quillon" }));
    expect(knownRoutes(theirs, own([first]))[0]?.owner).toBe("You");
    expect(knownRoutes(theirs, ownRoutes(ofHome([first]), { player: "me", name: null }))[0]?.owner).toBe("Quillon");
  });
});

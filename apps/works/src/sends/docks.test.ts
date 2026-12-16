import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { addOutpost, at, CART_HOLDS, create, item, MILLI, push, townSells, untally } from "@sequoia-leaf/factory";
import { LAND, player, route as roadOf, SITE } from "@sequoia-leaf/factory/test/routed.ts";
import { must } from "@sequoia-leaf/factory/test/yards.ts";
import { forgetLedger, fromLeaf } from "@sequoia-leaf/kit/purse.ts";
import { readWorld } from "@sequoia-leaf/world";

import { routeStats } from "../kinds/route-card.ts";
import { activeYard } from "../outposts/active.ts";
import { freightAt } from "../outposts/freight.ts";
import { S } from "../state.ts";
import { worldKnown } from "../world-known.ts";
import { chooseCarts, dockView, joinsOf, sendsOf } from "./docks.ts";
import { stillThere } from "./ends.ts";
import { cartSchedule } from "./road.ts";
import { trip } from "./trip.ts";

test("a free sender becomes a route to the chosen dock and follows a change of destination", () => {
  const home = create({ seed: 3, tier: 5 });
  const outpost = addOutpost(home, LAND, SITE);
  home.towns = { ...home.towns, between: [{ a: null, b: SITE, length: 900 }] };
  S.world = home;
  const [dx, dy] = home.land.depot;
  const x = dx - 4,
    y = dy + 4;
  for (const tx of [x, x + 1]) must(home, { do: "build", kind: "cartdock", x: tx, y, dir: 0 });
  const dock = () => dockView(x, y, false);
  expect(dock()).toMatchObject({ joined: null, loading: [] });
  must(home, { do: "build", kind: "loading", x: 20, y: 18, site: SITE, dir: 0 });
  const free = dock();
  if (free.joined || !free.loading[0]) throw Error("The new sender is missing");
  expect(stillThere(home, free.loading[0])).toBe(true);
  expect(freightAt(home, SITE)?.routes).toEqual([]);
  must(home, { do: "join", site: SITE, x: 20, y: 18, to: null, tx: x, ty: y });
  expect(stillThere(home, free.loading[0])).toBe(false);
  const route = dock().joined;
  if (!route?.ends) throw Error("The joined docks are missing");
  const { from, to } = route.ends;
  expect(from).toMatchObject({ site: SITE, tile: at(outpost, 20, 18) });
  expect(to).toMatchObject({ site: null, tile: at(home, x, y) });
  expect(trip(home, route.route)?.ends).toEqual(route.ends);
  expect(freightAt(home, SITE)?.routes).toEqual([{ id: route.route, from, to }]);
  must(home, { do: "changeDock", route: route.route, tx: x + 1, ty: y, swap: null });
  expect(stillThere(home, from)).toBe(true);
  expect(stillThere(home, to)).toBe(false);
  expect(dock()).toMatchObject({ joined: null, loading: [] });
  expect(trip(home, route.route)?.ends?.to.tile).toBe(at(home, x + 1, y));
  expect(freightAt(home, SITE)?.routes[0]?.to.tile).toBe(at(home, x + 1, y));
});

test("Max counts the till once and holds the quote until the member picks again", () => {
  const home = create({ seed: 3, tier: 3 });
  home.towns = { names: ["Guild Town", "Saltby"], ways: [null, 1600], orders: [] };
  S.world = home;
  const [dx, y] = home.land.depot;
  const x = dx + 4;
  must(home, { do: "build", kind: "loading", x, y, dir: 0 });
  must(home, { do: "send", town: 1, x, y });
  const route = home.routes[0];
  if (!route) throw Error("No road to Saltby");
  const quote = () => dockView(x, y, true).joined;
  fromLeaf({ coins: 4099, leaf: 0, version: 1 });
  try {
    home.till = MILLI;
    chooseCarts(route.id, "max");
    expect(quote()).toMatchObject({ count: 2, price: 4100, short: false });
    home.till += 2210 * MILLI;
    expect(quote()).toMatchObject({ count: 2, price: 4100 });
    chooseCarts(route.id, "max");
    expect(quote()).toMatchObject({ count: 3, price: 6310 });
    home.till--;
    expect(quote()).toMatchObject({ count: 3, price: 6310, short: true });
    route.carts++;
    expect(quote()).toMatchObject({ count: 1, price: 2100 });
  } finally {
    S.cartOrder = null;
    forgetLedger();
  }
});

test("the towns a cart can reach come nearest first, each with its own number, and a town without a road is left out", () => {
  const home = create({ seed: 3, tier: 3 });
  home.towns = { names: ["Guild Town", "Saltby", "Windhill"], ways: [null, 3200, 1600], orders: [] };
  S.world = home;
  const [dx, y] = home.land.depot;
  const x = dx + 4;
  must(home, { do: "build", kind: "loading", x, y, dir: 0 });
  const { towns, refused } = sendsOf(x, y);
  expect(refused).toBeNull();
  expect(towns.map((t) => [t.name, t.town, t.length])).toEqual([
    ["Windhill", 2, 1600],
    ["Saltby", 1, 3200],
  ]);
});

test("the cart picker follows the latest building list and prices the belt pointing into the dock first", () => {
  const home = create({ seed: 3, tier: 3 });
  const builds = [[], [item("hull"), item("steelhull")], [item("girder"), item("turbine")]];
  home.towns = { names: ["Guild Town", "Saltby", "Windhill"], ways: [null, 3200, 1600], orders: [], builds };
  S.world = home;
  const [dx, y] = home.land.depot;
  must(home, { do: "build", kind: "loading", x: dx + 4, y, dir: 0 });
  const { towns } = sendsOf(dx + 4, y);
  expect(towns.map((t) => [t.name, t.sales.map((g) => g.item)])).toEqual([
    ["Windhill", [item("girder"), item("turbine")]],
    ["Saltby", [item("hull"), item("steelhull")]],
  ]);
  home.towns = { ...home.towns, builds: [[], [], [item("hull")]] };
  expect(towns[0]?.sales.map((g) => g.item)).toEqual([item("hull")]);
  const x = dx + 3;
  must(home, { do: "build", kind: "belt", x, y, dir: 0 });
  const from = at(home, x, y);
  home.item[from] = item("stone");
  home.towns = {
    ...home.towns,
    orders: [null, null, { n: 1, want: untally({ hull: 40 }, 100), cap: untally({ hull: 10 }, 100), last: [] }],
  };
  expect(towns[0]?.sales[0]).toMatchObject({
    item: item("stone"),
    onLine: true,
    total: CART_HOLDS * townSells(item("stone"), home.open.tier),
  });
  home.item[from] = item("hull");
  expect(towns[0]?.sales).toHaveLength(1);
  expect(towns[0]?.sales[0]).toMatchObject({ onLine: true, building: true, ordered: 10 });
  home.dir[from] = 2;
  expect(towns[0]?.sales[0]?.onLine).toBe(false);
});

test("a dock joins your other yards: each with its cart docks, by the road Leaf told, or why not", () => {
  const world = readWorld(
    readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
  );
  const [home, gate] = [world.sites.find((s) => s.kind === "home"), world.sites.find((s) => s.kind === "outpost")];
  if (home === undefined || gate === undefined) throw new Error("no sites");
  Object.assign(worldKnown, { now: world, mine: home.id });
  const y = create({ seed: 3, tier: 5 });
  addOutpost(y, LAND, gate.id);
  y.towns = { ...y.towns, between: [{ a: null, b: gate.id, length: 900 }] };
  S.world = y;
  const [dx, dy] = y.land.depot;
  must(y, { do: "build", kind: "loading", x: dx + 4, y: dy, dir: 0 });
  // No cart dock at the outpost yet: listed, saying why.
  expect(joinsOf(dx + 4, dy)).toEqual({
    yards: [
      {
        site: gate.id,
        where: gate,
        name: expect.any(String),
        length: 900,
        docks: [],
        why: "Build a cart dock there first",
      },
    ],
    refused: null,
  });
  must(y, { do: "build", kind: "cartdock", x: 30, y: 18, dir: 0, site: gate.id });
  must(y, { do: "build", kind: "cartdock", x: 30, y: 20, dir: 0, site: gate.id });
  expect(joinsOf(dx + 4, dy).yards[0]?.docks).toEqual([18 * LAND.w + 30, 20 * LAND.w + 30]);
  // Not a loading dock: why, for every yard.
  expect(joinsOf(dx + 8, dy).refused).toBe("There is no loading dock there.");
});

test("both ends separate the timetable from the exit speed and count docked loads only once", () => {
  const { y } = player(3711, true);
  const r = roadOf(y);
  S.world = y;
  r.carts = 60;
  expect(cartSchedule(r)).toEqual([
    { label: "Cart schedule", value: "every 7.9 s" },
    { label: "With full carts", value: "25.3 items/s" },
  ]);
  if (!r.queued) throw Error("The new route cannot queue");
  push(r, 1, item("ore"));
  push(r, 2, item("gear"));
  push(r, 2, item("resin"));
  r.queued[0] = 1;
  const [dx, dz] = y.land.depot;
  const view = { exit: 10, queued: 1, onRoad: 2 };
  expect(dockView(dx - 2, dz, false).joined).toMatchObject(view);
  const receiver = routeStats(dx - 2, dz, false, { dockAt: dockView });
  expect(receiver).toContainEqual({ label: "Dock exit limit", value: "10 items/s", mark: "lowered" });
  expect(receiver).toContainEqual(expect.objectContaining({ label: "Belt to keep up", value: "Grade VIII" }));
  activeYard.enter(SITE);
  try {
    expect(dockView(20, 18, true).joined).toMatchObject(view);
    expect(routeStats(20, 18, true, { dockAt: dockView })).toContainEqual(
      expect.objectContaining({ label: "Belt to keep up", value: "Grade VIII" }),
    );
  } finally {
    activeYard.enter(null);
  }
  must(y, { do: "build", kind: "cartdock", x: dx + 3, y: dz, dir: 2 });
  must(y, { do: "changeDock", route: r.id, tx: dx + 3, ty: dz, swap: null });
  expect(dockView(dx + 3, dz, false).joined?.exit).toBe(0);
  must(y, { do: "build", kind: "belt", x: dx + 2, y: dz, dir: 2, grade: 2 });
  expect(dockView(dx + 3, dz, false).joined?.exit).toBe(3.75);
});

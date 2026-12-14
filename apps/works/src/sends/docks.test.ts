import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { addOutpost, create, item, MILLI } from "@sequoia-leaf/factory";
import { LAND } from "@sequoia-leaf/factory/test/routed.ts";
import { must } from "@sequoia-leaf/factory/test/yards.ts";
import { forgetLedger, fromLeaf } from "@sequoia-leaf/kit/purse.ts";
import { readWorld } from "@sequoia-leaf/world";

import { S } from "../state.ts";
import { worldKnown } from "../world-known.ts";
import { chooseCarts, dockView, joinsOf, sendsOf } from "./docks.ts";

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

test("each town says what it builds with, where Leaf told it, as many of each", () => {
  const home = create({ seed: 3, tier: 3 });
  const builds = [[], [item("hull"), item("steelhull")], [item("girder"), item("turbine")]];
  home.towns = { names: ["Guild Town", "Saltby", "Windhill"], ways: [null, 3200, 1600], orders: [], builds };
  S.world = home;
  const [dx, y] = home.land.depot;
  must(home, { do: "build", kind: "loading", x: dx + 4, y, dir: 0 });
  const { towns } = sendsOf(dx + 4, y);
  expect(towns.map((t) => [t.name, t.builds])).toEqual([
    ["Windhill", "girders and turbines"],
    ["Saltby", "hull sections and steel hulls"],
  ]);
  home.towns = { ...home.towns, builds: [[], [], [item("hull")]] };
  expect(towns[0]?.builds).toBe("hull sections");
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

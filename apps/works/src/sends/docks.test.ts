import { expect, test } from "bun:test";

import { create, item } from "@sequoia-leaf/factory";
import { must } from "@sequoia-leaf/factory/test/yards.ts";

import { S } from "../state.ts";
import { sendsOf } from "./docks.ts";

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
  expect(sendsOf(dx + 4, y).towns.map((t) => [t.name, t.builds])).toEqual([
    ["Windhill", "girders and turbines"],
    ["Saltby", "hull sections and steel hulls"],
  ]);
});

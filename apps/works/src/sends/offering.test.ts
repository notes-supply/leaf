import { expect, test } from "bun:test";

import { create } from "@sequoia-leaf/factory";
import { must } from "@sequoia-leaf/factory/test/yards.ts";

import { S } from "../state.ts";
import { sendsOf } from "./offering.ts";

test("the nearest town comes first, still with its own number, and a town without a road comes last", () => {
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
    ["Guild Town", 0, null],
  ]);
});

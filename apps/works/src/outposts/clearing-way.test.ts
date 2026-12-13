/**
 * What the way to an outpost's house reads of the yards (`clearing-way.ts`): what rides the carts to it, and not what
 * waits at a loading dock or has arrived; what its clearing still asks for, and the goods as a sentence says them.
 */
import { expect, test } from "bun:test";

import { addOutpost, ARRIVED, create, item, LAND, push, routeOf, WAITING } from "@sequoia-leaf/factory";

import { goodsWords, onRoadTo, stillAsked } from "./clearing-way.ts";

test("on the road to an outpost: what its carts carry, most first; not what waits at home, has arrived, or goes elsewhere", () => {
  const home = create({ seed: 3, tier: 7 });
  addOutpost(home, LAND, 7);
  const [plank, brick, stone] = [item("plank"), item("brick"), item("stone")];
  const to = routeOf({ id: 1, from: null, load: 0, to: 7, drop: 0, length: 400, since: 0 });
  for (const n of [plank, plank, plank]) push(to, 1, n);
  push(to, 2, brick);
  push(to, WAITING, stone);
  push(to, ARRIVED, stone);
  const elsewhere = routeOf({ id: 2, from: null, load: 1, to: 9, drop: 0, length: 400, since: 0 });
  push(elsewhere, 1, stone);
  home.routes.push(to, elsewhere);
  expect(onRoadTo(home, 7)).toEqual([
    [plank, 3],
    [brick, 1],
  ]);
  expect(goodsWords(onRoadTo(home, 7))).toBe("3 planks and 1 brick");
  expect(onRoadTo(home, null)).toEqual([]);
});

test("still asked: nothing while no plot is being cleared", () => {
  expect(stillAsked(create({ seed: 3 }))).toBeNull();
});

import { expect, test } from "bun:test";

import * as F from "@sequoia-leaf/factory";
import { must } from "@sequoia-leaf/factory/test/yards.ts";

import { cartValue } from "./prices.ts";

test("the full cart quote matches what reaches the order and the till, even across a cap", () => {
  const home = F.create({ seed: 3, tier: 3 });
  home.towns = F.townsFrom(home, {
    now: home.at,
    player: { id: "p", guest: false },
    seed: 0,
    room: 0,
    awards: [],
    postcards: {},
    world: {
      names: ["Guild Town", "Saltby"],
      ways: [null, 1600],
      orders: [null, { n: 1, want: { pipe: 40, pot: 20 }, cap: { pipe: 10, pot: 5 }, last: ["glass"] }],
      builds: [[], ["pipe", "hull"]],
    },
  });
  const [dx, y] = home.land.depot;
  const x = dx + 4;
  must(home, { do: "build", kind: "loading", x, y, dir: 0 });
  must(home, { do: "send", town: 1, x, y });
  const route = home.routes[0];
  if (!route) throw Error("No road to Saltby");
  // An order that also builds, one that doesn't, the last order, building only and half price.
  const goods = (["pipe", "pot", "glass", "hull", "plank"] as const).map(F.item);
  let total = 0;
  let ordered = 0;
  for (const item of goods) {
    const count = F.CART_HOLDS / goods.length;
    const price = cartValue(home, 1, item, count);
    total += price.total;
    ordered += price.ordered;
    for (let n = 0; n < count; n++) F.push(route, F.WAITING, item);
  }
  const sold = home.sold;
  while (home.tick <= route.since + F.oneWay(route.length)) F.step(home);
  const given = F.gaveTo(home, 1, 1).reduce((a, b) => a + b, 0);
  expect(given).toBe(15);
  expect(ordered).toBe(given);
  expect(total).toBe(home.sold - sold + given * F.MILLI);
  expect(cartValue(home, 1, F.item("pipe")).ordered).toBe(0);
});

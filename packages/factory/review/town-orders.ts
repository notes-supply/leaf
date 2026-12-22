/**
 * bun packages/factory/review/town-orders.ts
 * One powered Gatherer, one Mill and a belt, each at the grades available on entering a tier.
 * Measure steady output, not the road or goods still going to the yard's own work.
 */
import { goodsForMarks } from "@sequoia-leaf/core";
import { SHOPS } from "@sequoia-leaf/core/keepers.ts";

import * as F from "../src/index.ts";

const posted = F.drawOrder({ town: 0, kind: "capital", n: 1 });
const { target } = F.poolOf(posted.want);
const minutes = (n: number) => Number(n.toFixed(3));
const staple = F.item(F.TOWN_ORDERS.staples[0]);
const every = F.cartEvery(1, F.cartsMost(1));
const loads = (3600 / every) * F.TOWN_ROUTES;
const capacity = loads * F.CART_HOLDS;
const choices = [
  ...new Set([...F.TOWN_ORDERS.staples, ...F.TOWN_ORDERS.other, ...Object.values(F.TOWN_ORDERS.likes).flat()]),
];
console.log(
  "Per load",
  target,
  "goods,",
  target + posted.pay,
  "Coins,",
  F.helpFor(staple, target) / 10,
  "help for staples",
);
console.log(
  "Cart ceiling",
  loads,
  "loads per hour. The upper bound prices every slot at the best unlocked choice, even when the town does not ask for it.",
);
console.log(
  "Tier | Goods/min | Minutes/load | Help/h mill | Help/h carts, staples | Help/h upper bound | Research worth",
);
for (const tier of F.TIERS.keys()) {
  const { open } = F.create({ tier, seed: 1 });
  const { staples } = F.TOWN_ORDERS;
  const times = staples.map((name) => {
    const line = F.tree(F.item(name), target, F.highest(open, F.MILL));
    const input = line.from[0];
    if (!input || line.kind !== F.MILL || input.kind !== F.GATHERING || line.from.length !== 1)
      throw new Error("The starter line has changed");
    return Math.max(
      line.count,
      input.perMinute / F.gathers(input.item, F.highest(open, F.GATHERING)),
      target / F.carried(F.highest(open, F.BELT)),
    );
  });
  const slow = Math.max(...times);
  if (slow !== Math.min(...times)) throw new Error("Report the three staples separately");
  const rate = target / slow;
  const dock = F.locked(open, { build: F.LOADING }) === null;
  const best = Math.max(
    ...choices.flatMap((name) => {
      const make = F.itemNamed(name);
      return make !== null && F.locked(open, { make }) === null ? [F.helpFor(make)] : [];
    }),
  );
  const research = F.GOALS.reduce((sum, g, i) => sum + (g.tier === tier ? (F.ASK[i] ?? 0) : 0), 0);
  console.log(
    [
      tier,
      minutes(rate),
      minutes(slow),
      F.helpFor(staple, rate * 60) / 10,
      dock ? F.helpFor(staple, capacity) / 10 : 0,
      dock ? (best * capacity) / 10 : 0,
      research / 10,
    ].join(" | "),
  );
}
const last = SHOPS[SHOPS.length - 1];
if (!last) throw new Error("No shops");
const need = goodsForMarks(last.at);
console.log(
  last.name,
  last.at,
  "marks,",
  need,
  "goods,",
  Math.ceil(need / F.CART_HOLDS) / loads,
  "hours at capacity without letters",
);

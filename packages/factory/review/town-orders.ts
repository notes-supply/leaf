/**
 * bun packages/factory/review/town-orders.ts
 * One powered Gatherer, one Mill and a belt, each at the grades available on entering a tier.
 * Measure steady output, not the road or goods still going to the yard's own work.
 */
import * as F from "../src/index.ts";

const posted = F.drawOrder({ town: 0, kind: "capital", n: 1 });
const { target } = F.poolOf(posted.want);
const minutes = (n: number) => Number(n.toFixed(3));
console.log("Tier | Line per minute | Minutes | Coins arriving + when full | Matching worth");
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
  const help = F.shareOf(F.helpFor(tier), target, target);
  console.log([tier, minutes(target / slow), minutes(slow), `${target} + ${posted.pay}`, help / 10].join(" | "));
}
const total = F.ASK.reduce((sum, n) => sum + n, 0);
console.log("Worth of all finite research", total / 10, "minimum from real inputs", total / 20);

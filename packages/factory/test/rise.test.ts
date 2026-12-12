/**
 * The rise goes by worth (`RISE`, `risingWorth`, `plotPrice`): every 500,000 Coins of base price of the
 * land that rises a yard owns makes the rest 8% dearer, a part of 500,000 a part of that, and each Coin
 * of a plot's base is paid at the rise the yard has come to by then. So what the land costs depends only
 * on what is owned, in any order; the first ring keeps its prices.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";

const RISING = F.LAND.plots.filter(F.rises);
const NEAR = F.LAND.plots.filter((p) => !F.rises(p));

/** What the land that rises comes to bought in this order, from the first ring owned. */
function total(order: readonly F.Plotted[]): number {
  const y = { land: F.LAND, plots: NEAR.map((p) => p.plot) };
  let paid = 0;
  for (const p of order) {
    paid += F.plotPrice(y, p.plot);
    y.plots.push(p.plot);
  }
  return paid;
}

/** A shuffle by a seeded draw, the same each run. */
function shuffled<T>(xs: readonly T[], seed: number): T[] {
  let s = seed;
  const draw = (): number => {
    s = (s * 16_807) % 2_147_483_647;
    return s / 2_147_483_647;
  };
  return xs
    .map((x) => [draw(), x] as const)
    .toSorted((a, b) => a[0] - b[0])
    .map(([, x]) => x);
}

describe("the rise, by worth", () => {
  test("worked by hand: 500,000 from none is 520,000; again, 561,000; 250,000 owning 750,000 is 286,000", () => {
    // Steps of 1,000, 1,080 and 1,166 thousandths: the first 500,000 pays their mean from 0 to 1 (1,040),
    // the second from 1 to 2 (1,123), and 250,000 from 1.5 to 2 the rise of 1,123 and a half, less its climb.
    expect([F.rise(0), F.rise(1), F.rise(2), F.rise(1.5)]).toEqual([1000, 1080, 1166, 1123]);
    expect(F.risen(500_000, 0)).toBe(520_000);
    expect(F.risen(500_000, 500_000)).toBe(561_000);
    expect(F.risen(250_000, 750_000)).toBe(286_000);
  });

  test("the guild land's 72 plots that rise come to the same in 200 random orders, within 72,000 Coins", () => {
    expect(RISING.length).toBe(72);
    const cheapest = RISING.toSorted((a, b) => a.price - b.price);
    const totals = [
      cheapest,
      cheapest.toReversed(),
      ...Array.from({ length: 200 }, (_, k) => shuffled(RISING, k + 1)),
    ].map(total);
    const [least, most] = [Math.min(...totals), Math.max(...totals)];
    expect(most - least).toBeLessThanOrEqual(72_000);
    expect(Math.round(least / 1e6)).toBe(946);
  });

  test("counts what the land owned was worth, not how many plots: the three cheapest raise the rest less than the dearest alone", () => {
    const byPrice = RISING.toSorted((a, b) => a.price - b.price);
    const [three, dearest] = [byPrice.slice(0, 3), byPrice.at(-1)];
    const other = byPrice[10];
    if (!dearest || !other) throw new Error("too few plots");
    const owning = (ps: readonly F.Plotted[]) => ({ land: F.LAND, plots: [...NEAR, ...ps].map((p) => p.plot) });
    expect(F.risingWorth(owning(three))).toBe(three.reduce((sum, p) => sum + p.price, 0));
    expect(F.plotPrice(owning(three), other.plot)).toBe(F.risen(other.price, F.risingWorth(owning(three))));
    expect(F.plotPrice(owning(three), other.plot)).toBeLessThan(F.plotPrice(owning([dearest]), other.plot));
  });

  test("the first ring keeps its prices and counts for nothing", () => {
    const all = { land: F.LAND, plots: F.LAND.plots.map((p) => p.plot) };
    for (const p of NEAR) expect(F.plotPrice(all, p.plot)).toBe(p.price);
    expect(F.risingWorth({ land: F.LAND, plots: NEAR.map((p) => p.plot) })).toBe(0);
  });

  test("a plot's card says how much dearer buying it makes the rest, and the land put up for sale says the rule", () => {
    const y = { land: F.LAND, plots: NEAR.map((p) => p.plot) };
    const cheapest = RISING.reduce((a, b) => (b.price < a.price ? b : a));
    const dearest = RISING.reduce((a, b) => (b.price > a.price ? b : a));
    expect(F.riseLine(y, cheapest.plot)).toBe("Buying it makes the rest of your land less than 1% dearer.");
    expect(F.riseLine(y, dearest.plot)).toBe("Buying it makes the rest of your land 26% dearer.");
    expect(F.RISE_LINE).toBe("Every 500,000 Coins of land you buy, at its starting price, makes the rest 8% dearer.");
  });
  test("what the land a yard owns costs today is what buying it all from none charges, laid again at no price or not", () => {
    const y = F.emptyYard(F.LAND, 10);
    const order = [...NEAR.filter((p) => p.price > 0), ...RISING.slice(0, 12)];
    let paid = 0;
    for (const p of order) {
      paid += F.plotPrice(y, p.plot);
      y.plots.push(p.plot);
    }
    expect(F.landCost(y)).toBe(paid);
    const ids = order.map((p) => p.plot);
    // The other way round: within each rising plot's whole thousand.
    expect(Math.abs(F.ownedCost(F.LAND, ids.toReversed()) - paid)).toBeLessThan(12_000);
    // Laid again at no price, each counts for what it was worth.
    const relaid = { ...F.LAND, plots: F.LAND.plots.map((p) => ({ ...p, price: 0, worth: p.price })) };
    expect(F.ownedCost(relaid, ids)).toBe(paid);
    // Bare land counts for half (`isBare`): the guild land's one bare plot costs what half of it does.
    const bare = RISING.find((p) => F.isBare(F.LAND, p.plot));
    if (bare === undefined) throw new Error("the guild land has no bare plot");
    expect(F.ownedCost(F.LAND, [bare.plot])).toBe(F.risen(Math.floor(bare.price / 2), 0));
  });
});

/**
 * The rise goes by worth (`RISE`, `risingWorth`, `plotPrice`): every 500,000 Coins of base price of the
 * land that rises a yard owns makes the rest 8% dearer, a part of 500,000 a part of that, and each Coin
 * of a plot's base is paid at the rise the yard has come to by then. So what the land costs depends only
 * on what is owned, in any order; the first ring keeps its prices. From step 10 (5,000,000 owned, 2.152 times) it
 * rises no more (13-12).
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
    expect(Math.round(least / 1e6)).toBe(62);
  });

  test("counts what the land owned was worth, not how many plots: the three cheapest raise the rest less than the dearest alone", () => {
    const byPrice = RISING.toSorted((a, b) => a.price - b.price);
    const [three, dearest] = [byPrice.slice(0, 3), byPrice.at(-1)];
    const other = byPrice[10];
    if (!dearest || !other) throw new Error("too few plots");
    const owning = (ps: readonly F.Plotted[]) => ({ land: F.LAND, plots: [...NEAR, ...ps].map((p) => p.plot) });
    expect(F.risingWorth(owning(three))).toBe(three.reduce((sum, p) => sum + p.price, 0));
    expect(F.plotPrice(owning(three), other.plot)).toBe(F.risen(other.price, F.risingWorth(owning(three))) / 10);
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
    expect(F.RISE_LINE).toBe(
      "Every 500,000 Coins of land you buy, at its starting price, makes the rest 8% dearer, up to 2.152 times its starting price.",
    );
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
    expect(
      Math.abs(F.ownedCost(F.LAND, ids.toReversed()) - F.homeSaving({ ...y, plots: ids.toReversed() }) - paid),
    ).toBeLessThan(12_000);
    // Laid again at no price, each counts for what it was worth.
    const relaid = { ...F.LAND, plots: F.LAND.plots.map((p) => ({ ...p, price: 0, worth: p.price })) };
    expect(F.ownedCost(relaid, ids) - F.homeSaving({ land: relaid, plots: ids })).toBe(paid);
    // Bare land counts for half (`isBare`): the guild land's one bare plot costs what half of it does.
    const bare = RISING.find((p) => F.isBare(F.LAND, p.plot));
    if (bare === undefined) throw new Error("the guild land has no bare plot");
    expect(F.ownedCost(F.LAND, [bare.plot])).toBe(F.risen(Math.floor(bare.price / 2), 0));
  });
});

/** What rising land of these bases comes to bought in this order, from none owned. */
function totalOf(order: readonly number[]): number {
  let [worth, sum] = [0, 0];
  for (const b of order) {
    sum += F.risen(b, worth);
    worth += b;
  }
  return sum;
}

describe("the rise stops at step 10 (13-12)", () => {
  test("step 10 is 2.152 times, and it stays there", () => {
    expect([F.RISE_TOP, F.rise(9), F.rise(9.5), F.rise(10), F.rise(11), F.rise(90)]).toEqual([
      2152, 1993, 2072.5, 2152, 2152, 2152,
    ]);
  });

  test("a plot below step 10 costs what it did; past it, 2.152 times its base, floored once to whole thousands", () => {
    // Below: the rise as before (worked by hand above), up to the join.
    expect(F.risen(500_000, 4_500_000)).toBe(1_036_000);
    // Past it: 170,000 owning 19,792,000 (the study's first proxy plot) is 2,152 x 170 = 365,840, floored.
    expect(F.risen(170_000, 19_792_000)).toBe(365_000);
    expect(F.risen(500_000, 5_000_000)).toBe(1_076_000);
    expect(F.risen(500_000, 90_000_000)).toBe(1_076_000);
    // Across it: 100,000 climbing from 9.8 steps to the join (1,993 x 0.2 + 159 x 0.36 / 2 = 427.22 thousandths a
    // step of 500,000: 213,610 Coins), then 100,000 flat at 2.152 (215,200): 428,810, floored once.
    expect(F.risen(200_000, 4_900_000)).toBe(428_000);
  });

  test("bought in any order the rising land comes to the same, past the join too, and no plot's price passes a safe integer", () => {
    const bases = Array.from({ length: 120 }, (_, k) => 100_000 + ((k * 7919) % 900_000));
    const [up, down] = [totalOf(bases.toSorted((a, b) => a - b)), totalOf(bases.toSorted((a, b) => b - a))];
    expect(Math.abs(up - down)).toBeLessThan(120_000);
    expect(Number.isSafeInteger(F.risen(4_000_000, 1e12))).toBe(true);
  });

  test("bare land counts half past the join as before it", () => {
    const y = F.emptyYard(F.LAND, 10);
    const rising = F.LAND.plots.filter(F.rises);
    for (const p of rising) y.plots.push(p.plot);
    const bare = { ...F.LAND, plots: F.LAND.plots.map((p) => ({ ...p, bare: true })) };
    const last = rising.at(-1);
    if (!last) throw new Error("no plot rises");
    const owning = { land: bare, plots: y.plots.filter((q) => q !== last.plot) };
    expect(F.risingWorth(owning)).toBeGreaterThan(0);
    expect(F.plotPrice(owning, last.plot)).toBe(F.risen(Math.floor(last.price / 2), F.risingWorth(owning)));
  });

  test("a plot's card past the join says the land is at its most", () => {
    const y = { land: F.LAND, plots: F.LAND.plots.map((p) => p.plot) };
    const last = F.LAND.plots.findLast(F.rises);
    if (!last) throw new Error("no plot rises");
    const owning = { land: F.LAND, plots: y.plots.filter((q) => q !== last.plot) };
    expect(F.risingWorth(owning)).toBeGreaterThan(5_000_000);
    expect(F.riseLine(owning, last.plot)).toBe("Your land is at 2.152 times its starting price, the most it rises.");
  });
});

describe("room at home from tier 3", () => {
  test("a tenth until the last partial plot, then the full price. A plot never costs more, including after a move", () => {
    const y = F.create({ seed: 5, tier: 8 });
    let paid = 0;
    for (const p of [...NEAR, ...RISING]) {
      if (y.plots.includes(p.plot)) continue;
      const full = F.fullPlotPrice(y, p.plot);
      const due = F.plotPrice(y, p.plot);
      expect(F.plotPrice({ land: y.land, plots: y.plots, site: 23 }, p.plot)).toBe(full);
      expect(due).toBeLessThanOrEqual(full);
      expect(due).toBeGreaterThanOrEqual(0);
      if (p.step < 3) expect(due).toBe(full);
      paid += due;
      y.plots.push(p.plot);
      expect(F.landCost(y)).toBe(paid);
    }
    expect(F.fullLandCost(y) - paid).toBe(4_500_000);
    expect(F.roomPrice(1_206_000, 40_000)).toBe(120_600);
    expect(F.roomPrice(1_206_000, 4_900_000)).toBe(1_116_000);
    expect(F.roomPrice(1_206_000, 5_000_000)).toBe(1_206_000);
  });
});

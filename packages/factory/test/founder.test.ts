/**
 * A founder's Coins (`founderCoins`): what the cheapest plot the yard can buy next costs at the grant. Of the plots for
 * sale; with none for sale, of every plot it does not own yet; for a yard that owns every plot, its dearest's.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { bought, buying, clearedFor, must } from "./yards.ts";

const plot = (y: F.Yard, id: string): F.Plot => F.plotOn(y.land, id);
const forSale = (y: F.Yard): F.Plot[] =>
  y.land.plots.filter((p) => F.plotState(y, p.plot).state === "for sale").map((p) => p.plot);

describe("a founder's Coins", () => {
  test("are the price of the cheapest plot for sale: a new yard's Long Meadow, 300", () => {
    const y = F.create({ seed: 5, tier: 3 });
    expect(forSale(y).map((p) => F.fullPlotPrice(y, p))).toEqual(expect.arrayContaining([1000, 500, 900, 300]));
    expect(F.founderCoins(y)).toBe(300);
  });

  test("still cover the full price of the cheapest plot for sale past the first ring, risen by the plots that rise it owns already", () => {
    const y = F.create({ seed: 5, tier: 5 });
    for (const p of ["meadow", "bank", "stream", "quarry", "grove", "hollow", "seam", "pond"]) bought(y, p);
    const coins = F.founderCoins(y);
    const prices = forSale(y).map((p) => F.fullPlotPrice(y, p));
    expect(prices.length).toBeGreaterThan(0);
    expect(coins).toBe(Math.min(...prices));
    // The Coins alone buy it; then, one that rises bought, the next cheapest costs more, and so do the Coins.
    const cheapest = forSale(y).find((p) => F.fullPlotPrice(y, p) === coins);
    if (cheapest === undefined) throw new Error("no plot for sale at the Coins");
    clearedFor(y, y.land.plots[cheapest]?.id ?? "");
    expect(F.buyPlot(y, cheapest, F.plotPrice(y, cheapest), coins)).toEqual({ ok: true, cost: coins / 10 });
    expect(F.founderCoins(y)).toBeGreaterThan(coins);
  });

  test("with nothing for sale, are the price of the cheapest plot not owned yet", () => {
    // Tier 1 opens the Meadow alone: bought, nothing is for sale until tier 2, and the Clay Bank (500) is the cheapest left.
    const y = F.create({ seed: 5, tier: 1 });
    must(y, buying(y, "meadow"));
    expect(forSale(y)).toEqual([]);
    expect(F.founderCoins(y)).toBe(F.fullPlotPrice(y, plot(y, "bank")));
    expect(F.founderCoins(y)).toBe(500);
  });

  test("for a yard that owns every plot, are what its dearest plot would cost it bought last", () => {
    const y = F.create({ seed: 5, tier: 5 });
    const all = y.land.plots.map((p) => p.plot);
    y.plots.splice(0, y.plots.length, ...all);
    const last = all.map((p) => F.fullPlotPrice({ land: y.land, plots: all.filter((q) => q !== p) }, p));
    expect(F.founderCoins(y)).toBe(Math.max(...last));
    // The fourth ring's plots, risen by every other plot that rises: far past what the first rings cost.
    expect(F.founderCoins(y)).toBeGreaterThan(100_000);
  });
});

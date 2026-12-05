/**
 * The prices on the map (`mapprice.ts`): every plot for sale that touches the yard's land has its
 * price now, whether it can be bought yet or must be cleared first; those it can are marked ready.
 */
import { expect, test } from "bun:test";

import {
  buyPlot,
  create,
  LAND,
  play,
  plotName,
  plotOn,
  plotPrice,
  plotState,
  readCommand,
  type Yard,
} from "@sequoia-leaf/factory";
import { whole } from "@sequoia-leaf/kit/say.ts";

import { mapScale, mapZoom, salesOf } from "./mapprice.ts";

/** A yard past tier 4's commission that owns the first ring's nine plots: the second ring for sale round them. */
function nine(): Yard {
  const y = create({ seed: 5, tier: 5 });
  for (let more = true; more;) {
    const p = y.land.plots.find((q) => q.ring === 1 && plotState(y, q.plot).state === "for sale");
    more = p !== undefined;
    if (p) buyPlot(y, p.plot, plotPrice(y, p.plot), Infinity);
  }
  return y;
}

/** Gives the yard a command it must take. */
function give(y: Yard, c: Record<string, unknown>): void {
  const read = readCommand({ tick: y.tick, ...c });
  if (!read || "refused" in play(y, read)) throw new Error(`${String(c.do)} was refused`);
}

/** The plots the map prices, by name, each with its price and whether it is ready to buy. */
const priced = (y: Yard): string[] =>
  salesOf(y, 1).map((s) => {
    const p = y.land.plots.find((q) => q.x + q.w / 2 === s.x && q.y + q.h / 2 === s.y);
    return `${p ? plotName(LAND, p.plot) : "?"} ${s.price}${s.ready ? " ready" : ""}`;
  });

test("prices every plot for sale that touches the yard's land, cleared or not, at its price now; marks those that can be bought now", () => {
  const y = nine();
  const forSale = y.land.plots.filter((p) => plotState(y, p.plot).state === "for sale");
  expect(forSale.length).toBeGreaterThan(4);
  // Each plot of the second ring round the nine must be cleared first: priced, not ready.
  expect(priced(y)).toEqual(forSale.map((p) => `${plotName(LAND, p.plot)} ${whole(plotPrice(y, p.plot))}`));
  // The Old Workings cleared, it is ready to buy, at its price then; the rest are as they were.
  const workings = plotOn(LAND, "workings");
  give(y, { do: "clearPlot", plot: "workings" });
  expect(priced(y)).toEqual(forSale.map((p) => `${plotName(LAND, p.plot)} ${whole(plotPrice(y, p.plot))}`));
  y.clearing?.filled.set(LAND.plots[workings]?.clearing ?? []);
  give(y, { do: "handClearing", plot: "workings", start: y.clearing?.start });
  expect(priced(y).filter((s) => s.endsWith(" ready"))).toEqual([`workings ${whole(plotPrice(y, workings))} ready`]);
  expect(priced(y).length).toBe(forSale.length);
});

test("a plot that needs no clearing is ready to buy as soon as it is for sale", () => {
  const y = create({ seed: 5, tier: 5 });
  const sales = salesOf(y, 1);
  expect(sales.length).toBeGreaterThan(0);
  expect(sales.every((s) => s.ready)).toBe(true);
});

test("the map is drawn at 3 pixels a tile, or at 2 where 3 would leave it one screen pixel to each of its own and 2 gives two, or 3 does not fit", () => {
  // The land of nine plots by nine in a phone's sheet, 340 CSS pixels wide and about as tall again.
  const large = [144, 108] as const;
  const before = [112, 84] as const;
  // Two screen pixels to a CSS pixel: at 3 a tile it would be 432 of them in 680, one each; at 2, 288, two each.
  expect([mapScale(...large, 680, 1000), mapZoom(...large, 2, 680, 1000)]).toEqual([2, 2]);
  // Three to a CSS pixel, and the land before the fourth ring at two, keep 3 a tile.
  expect([mapScale(...large, 1020, 1500), mapZoom(...large, 3, 1020, 1500)]).toEqual([3, 2]);
  expect([mapScale(...before, 680, 1000), mapZoom(...before, 3, 680, 1000)]).toEqual([3, 2]);
  // Where neither has two to spare it is 3 a tile, one each, if that fits; in the sheet beside the yard, 358
  // pixels wide at one to a CSS pixel, the land of nine plots by nine fits only at 2, and the land before at 3.
  expect([mapScale(...large, 450, 600), mapZoom(...large, 3, 450, 600)]).toEqual([3, 1]);
  expect([mapScale(...large, 358, 400), mapScale(...before, 358, 400)]).toEqual([2, 3]);
  // With no room for either, the smaller.
  expect(mapScale(...large, 200, 200)).toBe(2);
});

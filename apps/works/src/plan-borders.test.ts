/**
 * Plot borders (B) over a yard's plan, far out and on the map (`overPlan`): drawn when on, whether the yard stands
 * alone or on its site in the country, where every yard stands since the world opened; round the plots it can buy too,
 * dimmer than its own; and with them off, round the one plot for sale asked about.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";

import { buyPlot, create, plotPrice, plotState, type Yard } from "@sequoia-leaf/factory";
import type { Pen } from "@sequoia-leaf/kit/pix.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";

import { layout } from "./layout.ts";
import { makePlan, overPlan, paintPlan } from "./plan.ts";
import { shapes } from "./shapes.ts";

const away = { take: (): void => undefined };
beforeAll(() => {
  away.take = standInCanvases(new FakeCard());
});
afterAll(() => away.take());

/** A yard of two plots, with plots for sale round them. */
function twoPlots(): Yard {
  const y = create({ seed: 1, tier: 2 });
  const next = y.land.plots.find((p) => p.ring === 1 && plotState(y, p.plot).state === "for sale");
  if (!next) throw new Error("no plot for sale");
  buyPlot(y, next.plot, plotPrice(y, next.plot), Infinity);
  return y;
}

/** Each picture `overPlan` lays over the yard's plan (`sited` or alone), as where it goes and how strong. */
function laid(y: Yard, sited: boolean, borders: boolean, lit = -1): string[] {
  const plan = makePlan(4, sited);
  paintPlan(plan, y, layout(y));
  const pics: string[] = [];
  const pen: Pen = { rect: () => undefined, pic: (_p, x, y0, a = 1) => void pics.push(`${x},${y0}@${a}`) };
  overPlan(pen, plan, y, 0, 0, borders, undefined, lit);
  return pics;
}

/** What `more` lays that `base` does not. */
const added = (more: readonly string[], base: readonly string[]): string[] => {
  const left = [...base];
  return more.filter((p) => {
    const at = left.indexOf(p);
    if (at < 0) return true;
    left.splice(at, 1);
    return false;
  });
};

/** How many runs the outlines of plots `ns` have, one strip each on a plan. */
const runsOf = (y: Yard, ns: readonly number[]): number =>
  ns.reduce((sum, n) => sum + (shapes(y.land)[n]?.runs.length ?? 0), 0);

test("plot borders turned on outline your plots and, dimmer, the plots you can buy, on its site as alone", () => {
  const y = twoPlots();
  const owned = y.land.plots.flatMap((p, n) => (y.plots.includes(p.plot) ? [n] : []));
  const sale = y.land.plots.flatMap((p, n) => (plotState(y, p.plot).state === "for sale" ? [n] : []));
  expect([owned.length, sale.length > 0]).toEqual([2, true]);
  for (const sited of [false, true]) {
    const strips = added(laid(y, sited, true), laid(y, sited, false));
    const alpha = strips.map((s) => Number(s.split("@")[1]));
    const own = Math.max(...alpha);
    // Your own plots' strips, as strong as before; each plot for sale's, dimmer.
    expect(alpha.filter((a) => a === own).length).toBe(runsOf(y, owned));
    expect(alpha.filter((a) => a < own).length).toBe(runsOf(y, sale));
  }
});

test("with plot borders off, the plot for sale asked about is outlined alone, and a plot you own is not", () => {
  const y = twoPlots();
  const sale = y.land.plots.findIndex((p) => plotState(y, p.plot).state === "for sale");
  const owned = y.land.plots.findIndex((p) => y.plots.includes(p.plot));
  const off = laid(y, true, false);
  expect(added(laid(y, true, false, sale), off).length).toBe(runsOf(y, [sale]));
  expect(added(laid(y, true, false, owned), off)).toEqual([]);
  // In the same tone as with borders on.
  expect(added(added(laid(y, true, false, sale), off), added(laid(y, true, true), off))).toEqual([]);
});

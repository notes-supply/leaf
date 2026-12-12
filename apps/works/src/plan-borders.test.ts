/**
 * Plot borders (B) over a yard's plan, far out and on the map (`overPlan`): drawn when on, whether the yard stands
 * alone or on its site in the country, where every yard stands since the world opened.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";

import { buyPlot, create, plotPrice, plotState } from "@sequoia-leaf/factory";
import type { Pen } from "@sequoia-leaf/kit/pix.ts";
import { FakeCard, standInCanvases } from "@sequoia-leaf/kit/standin-gl.ts";

import { layout } from "./layout.ts";
import { makePlan, overPlan, paintPlan } from "./plan.ts";

const away = { take: (): void => undefined };
beforeAll(() => {
  away.take = standInCanvases(new FakeCard());
});
afterAll(() => away.take());

/** How many pictures `overPlan` lays over a yard of two plots on a plan (`sited` or alone), borders on or off. */
function laid(sited: boolean, borders: boolean): number {
  const y = create({ seed: 1, tier: 2 });
  const next = y.land.plots.find((p) => p.ring === 1 && plotState(y, p.plot).state === "for sale");
  if (!next) throw new Error("no plot for sale");
  buyPlot(y, next.plot, plotPrice(y, next.plot), Infinity);
  const plan = makePlan(4, sited);
  paintPlan(plan, y, layout(y));
  let pics = 0;
  const pen: Pen = { rect: () => undefined, pic: () => void pics++ };
  overPlan(pen, plan, y, 0, 0, borders);
  return pics;
}

test("plot borders turned on show over the plan of a yard on its site, as over a yard alone", () => {
  // Four runs round each of its two plots, one picture each.
  expect(laid(false, true) - laid(false, false)).toBe(8);
  expect(laid(true, true) - laid(true, false)).toBe(8);
});

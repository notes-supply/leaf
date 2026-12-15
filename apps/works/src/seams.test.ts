import { expect, test } from "bun:test";

import { item, type Land, NONE } from "@sequoia-leaf/factory";
import { LAND } from "@sequoia-leaf/factory/test/routed.ts";

import { isSeam, seamAt, seamCounts } from "./seams.ts";

test("a gatherer's tile as seams go: a seam makes loads, the same thing's plain bed one at a time, others nothing to say", () => {
  const deposit = Uint8Array.from(LAND.deposit);
  const rich = new Uint8Array(deposit.length);
  const [seam, bed, other, bare] = [0, 1, 2, 3];
  deposit.set([item("ore"), item("ore"), item("clay"), NONE], 0);
  rich[seam] = 30;
  const land: Land = { ...LAND, deposit, rich };
  expect(isSeam(land, seam)).toBe(true);
  expect(seamAt(land, seam)).toEqual({ thing: item("ore"), on: true, load: 30 });
  expect(seamAt(land, bed)).toEqual({ thing: item("ore"), on: false, load: 30 });
  expect(seamAt(land, other)).toBeNull();
  expect(seamAt(land, bare)).toBeNull();
  expect(seamAt(LAND, seam)).toBeNull();
});

test("a yard's seams by thing: those on plots it owns to work now, and all of them", () => {
  const deposit = Uint8Array.from(LAND.deposit);
  const rich = new Uint8Array(deposit.length);
  const plot = Uint8Array.from(LAND.plot);
  deposit.set([item("ore"), item("ore"), item("ore")], 0);
  rich.set([30, 30, 30], 0);
  // The third seam on a plot of its own, not owned.
  plot[2] = 255;
  const land: Land = { ...LAND, deposit, rich, plot };
  const owned = LAND.plots.map((p) => p.plot);
  const ore = { thing: item("ore"), load: item("ore30"), all: 3 };
  expect(seamCounts({ land, plots: [] })).toEqual([{ ...ore, now: 0 }]);
  expect(seamCounts({ land, plots: owned })).toEqual([{ ...ore, now: 2 }]);
  expect(seamCounts({ land: LAND, plots: owned })).toEqual([]);
});

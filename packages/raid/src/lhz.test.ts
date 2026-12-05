/**
 * LHZ outside the fight: nothing of it before Penguin Month opens and all of it at that moment, with
 * Yule and the Honorary Badge; and Vi one more, as Up The Tree opens at the same moment (6 December,
 * 00:00 UTC). In normal mode every era reaches its second step: its figures in the set and the badge,
 * Vi alone once Yule's banner closes (5 January).
 */
import { describe, expect, test } from "bun:test";

import { BANNERS } from "./content/banners.ts";
import { catalogAt } from "./content/catalog.ts";
import { traitsOf } from "./content/figures.ts";
import { traitReach, traitShown } from "./content/reach.ts";
import { eraAt, RELEASES } from "./content/releases.ts";

const PENGUINS = BANNERS.find((b) => b.id === "penguin-month")?.from ?? 0;
const YULE_CLOSES = BANNERS.find((b) => b.id === "penguin-month")?.until ?? 0;
const around = (at: number) => [catalogAt(eraAt(at - 1)), catalogAt(eraAt(at))] as const;

describe("LHZ arrives", () => {
  test("with Penguin Month and Up The Tree: the trait, Yule's and Vi's third trait, the badge and its charm, and the chip's steps", () => {
    const [before, at] = around(PENGUINS);
    expect([before.ids.traits.includes("lhz"), at.ids.traits.includes("lhz")]).toEqual([false, true]);
    expect([before.ids.emblems.includes("lhzcharm"), at.ids.emblems.includes("lhzcharm")]).toEqual([false, true]);
    expect([before.ids.boons.includes("lhzcharm"), at.ids.boons.includes("lhzcharm")]).toEqual([false, true]);
    expect(traitsOf(at, "yule")).toEqual(["huddle", "mender", "lhz"]);
    expect(traitsOf(at, "vi")).toEqual(["canopy", "chorus", "lhz"]);
    // The chip: nothing to show before; at the moment both steps, Yule and Vi in the set, and the badge.
    expect([traitShown(before, "lhz", 0, false).steps, traitShown(at, "lhz", 0, false).steps]).toEqual([[], [1, 2]]);
    expect([traitReach(at, "lhz", false), traitReach(at, "lhz")]).toEqual([2, 3]);
  });

  test("Yule's banner closing leaves Vi: normal mode still reaches both steps", () => {
    const [before, at] = around(YULE_CLOSES);
    expect([before.figures.yule?.everyones, at.figures.yule?.everyones]).toEqual([true, false]);
    expect([before.figures.vi?.everyones, at.figures.vi?.everyones]).toEqual([true, true]);
    expect([traitReach(before, "lhz", false), traitReach(at, "lhz", false)]).toEqual([2, 1]);
    for (const cat of [before, at]) expect(traitShown(cat, "lhz", 0, false).steps).toEqual([1, 2]);
  });

  test("every era from Penguin Month reaches both steps in normal mode, and none before has it", () => {
    for (const r of RELEASES) {
      const cat = catalogAt(eraAt(r.at));
      const steps = r.at >= PENGUINS ? [1, 2] : [];
      expect([r.id, traitShown(cat, "lhz", 0, false).steps]).toEqual([r.id, steps]);
    }
  });
});

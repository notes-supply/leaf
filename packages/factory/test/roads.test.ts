/** The Guild Works' road upgrades (`src/roads.ts`): what a step costs, the step what is given pays for, how fast, and where a road ends. */
import { describe, expect, it } from "bun:test";

import * as F from "../src/index.ts";

describe("a road's steps", () => {
  it("cost 2,000,000 Coins for the first and 1.25 times the one before for each after", () => {
    expect([F.stepCost(1), F.stepCost(2), F.stepCost(3), F.stepCost(10), F.stepCost(20)]).toEqual([
      2_000_000, 2_500_000, 3_125_000, 14_901_161, 138_777_878,
    ]);
  });

  it("are reached only when both Coins and goods worth as many Coins have paid for them, and say what the next asks", () => {
    const step1 = F.stepCost(1) * F.MILLI;
    expect(F.roadState(1000, 2_000_000, 0)).toEqual({
      step: 0,
      faster: 1,
      finished: false,
      next: { coins: 0, goods: step1 },
    });
    expect(F.roadState(1000, 4_500_000, step1 + 2_500_000 * F.MILLI)).toMatchObject({
      step: 2,
      next: { coins: 3_125_000 },
    });
    expect(F.roadState(1000, 4_500_000, step1)).toMatchObject({
      step: 1,
      next: { coins: 0, goods: 2_500_000 * F.MILLI },
    });
  });

  it("make carts 4% faster each, compounding", () => {
    expect(F.fasterAt(0)).toBe(1);
    expect(F.fasterAt(1)).toBeCloseTo(1.04, 10);
    expect(F.fasterAt(10)).toBeCloseTo(1.4802, 4);
    expect(F.fasterAt(25)).toBeCloseTo(2.6658, 4);
  });

  it("end where a cart crosses the road in a tile's time: finished, asking nothing more", () => {
    expect(F.mostSteps(1)).toBe(0);
    expect(F.mostSteps(303)).toBe(146);
    expect(F.fasterAt(F.mostSteps(303))).toBeGreaterThanOrEqual(303);
    expect(F.fasterAt(F.mostSteps(303) - 1)).toBeLessThan(303);
    expect(F.roadState(1, 0, 0)).toEqual({ step: 0, faster: 1, finished: true, next: null });
    // A road of 2 tiles is finished at step 18; given far more, it stays there.
    const at = F.mostSteps(2);
    expect(F.roadState(2, 1e15, 1e18)).toMatchObject({ step: at, finished: true, next: null });
  });

  it("count goods at the depot's price, in thousandths of a Coin", () => {
    const given = F.untally({ tarmac: 1000, sleeper: 10 }, 1e9);
    expect(F.goodsWorth(given)).toBe(
      1000 * F.arrivalOf(F.item("tarmac"), 10) + 10 * F.arrivalOf(F.item("sleeper"), 10),
    );
  });
});

/**
 * The order clerk: the tier 8 research that lets the page hand filled side orders over by itself
 * (`Unlocks.autohand`). Its place and price as the tables have them, at least the dearest tier 8
 * research before it; what is open before and once it is known, at tier 8 and after the first launch
 * (tier 9), kept and read back; and `locked` asked of it. That Leaf and the page refuse a hand-over
 * the page marks as its own without it, and do it as a pressed one with it, is in `visits.test.ts`.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { designYard } from "./designed.ts";
import { factoryGoals, factoryResearch, learn } from "./goals.ts";
import { give } from "./yards.ts";

const CLERK = F.goal("clerk");
const LOCKED_WHY = expect.stringContaining("Order clerk");
/** Every folio a goal wants, together. */
const folios = (g: F.Goal): number => F.FOLIOS.reduce((sum, f) => sum + (F.GOALS[g]?.want[f] ?? 0), 0);
/** Whether a yard's page may hand orders over by itself, as the rules say it, and as `open` holds it. */
const may = (y: F.Yard): [boolean, boolean] => [F.locked(y.open, { autohand: true }) === null, y.open.autohand];

describe("the order clerk", () => {
  test("pays a yard that knew it when it got cheaper the Star folios above its price now, at the depot's price for them", () => {
    const y = designYard(10);
    expect(F.clerkRefund(y)).toBe(((F.CLERK_WAS.star - 20_000) * F.arrivalOf(F.item("star"), y.open.tier)) / 1000);
    expect(F.clerkRefund(y)).toBe(1_620_000);
    expect(F.clerkRefund(F.create({ seed: 1, tier: 7 }))).toBe(0);
  });

  test("is tier 8 research needing nothing first, costing what the research table says, no more than tier 8's cheapest, and unlocks automatic hand-over alone", () => {
    const info = F.GOALS[CLERK];
    const kept = F.RESEARCH.find((r) => r.id === "clerk");
    if (!info || !kept) throw new Error("no order clerk");
    expect([info.kind, info.tier, info.title, info.needs]).toEqual(["research", 8, "Order clerk", []]);
    for (const n of F.ALL_ITEMS)
      expect([F.itemName(n), info.want[n]]).toEqual([F.itemName(n), kept.cost[F.itemName(n)] ?? 0]);
    const others = factoryGoals.filter((g) => g !== CLERK && F.GOALS[g]?.kind === "research" && F.GOALS[g]?.tier === 8);
    expect(others.length).toBeGreaterThan(0);
    // It saves presses, so it costs no more than the cheapest research of its tier (14-12, the lead).
    expect(folios(CLERK)).toBe(Math.min(...others.map(folios)));
    // After every goal there was before it, so that none moved its number (a yard's check counts by
    // them): only research put on the end since comes after it, tier 9's, tier 10's, the plan archive, Overclocking
    // and the reactor's.
    expect(factoryGoals.slice(factoryGoals.indexOf(CLERK) + 1).map((g) => F.GOALS[g]?.id)).toEqual([
      ...factoryResearch.filter((r) => r.tier === 9 && r.id !== "reactor").map((r) => r.id),
      ...factoryResearch.filter((r) => r.tier === 10).map((r) => r.id),
      "planarchive",
      "overclocking",
      "reactor",
    ]);
    expect(F.unlockedBy(CLERK, F.LAND).map((u) => [u.is, u.name])).toEqual([["autohand", "Automatic hand-over"]]);
    expect(F.ALL_GOALS.filter((g) => F.GOALS[g]?.unlocks.autohand === true)).toEqual([CLERK]);
  });

  test("is not open to study before tier 8", () => {
    const y = F.create({ seed: 5, tier: 7 });
    expect([y.open.tier, F.ready(y.open, CLERK)]).toEqual([7, false]);
    const did = give(y, { do: "study", research: "clerk" });
    expect("refused" in did && did.refused).toBe("cannot_study");
    expect(may(y)).toEqual([false, false]);
    expect(F.locked(y.open, { autohand: true })).toEqual(LOCKED_WHY);
  });

  test("unlocks it only once known: not with tier 8 open, nor with the first launch made without it; known, it stays so read back and after the launch", () => {
    const y = F.create({ seed: 6, tier: 8 });
    expect([y.open.tier, F.ready(y.open, CLERK), ...may(y)]).toEqual([8, true, false, false]);
    learn(y, CLERK);
    expect([y.open.done[CLERK], ...may(y)]).toEqual([1, true, true]);
    const back = F.decode(F.encode(y), y.land);
    if (!back) throw new Error("the yard does not read back");
    expect(may(back)).toEqual([true, true]);
    // A yard with all of tier 8 done, its first launch among it, reads as tier 9 and keeps it.
    const launched = F.create({ seed: 7, tier: 9 });
    expect([launched.open.tier, launched.open.done[F.goal("launch")], launched.open.done[CLERK]]).toEqual([9, 1, 1]);
    expect(may(launched)).toEqual([true, true]);
    // It is the research that unlocks it, not the tier: the same goals without it unlock nothing.
    const without = F.openOf(launched.done.filter((g) => g !== CLERK));
    expect([without.tier, without.autohand, F.locked(without, { autohand: true })]).toEqual([9, false, LOCKED_WHY]);
  });
});

/**
 * The scrap smelter (tier 9): a second piece that breaks salvage, into metal only. Its kind and its
 * mix; copper, ingots and slag planned, worked out and locked as before, the smelter a second way to
 * come by each; its pace beside the breaker's and the still's; its research; and by the real rules, a
 * gatherer on salvage feeding one, its order of 20, its stopping with nowhere to send the next thing,
 * short of power, its smog and the yard's books; kept and read back; and Leaf's copy and the page's
 * agreeing across a day.
 */
import { describe, expect, test } from "bun:test";

import type { Ctx } from "@sequoia-leaf/core";

import * as F from "../src/index.ts";
import { bareLand } from "./land.ts";
import { bareYard, crate, fill, put, pylons, until } from "./launch.ts";
import { BIN, smelterYard as stagedYard, SMELTS } from "./smelteryard.ts";

const SMELTER = F.kind("smelter");
const [SALVAGE, COPPER, INGOT, SLAG] = [F.item("salvage"), F.item("copper"), F.item("ingot"), F.item("slag")];
/** At half what it was tuned to, since 12-12 (the late game's research costs half). */
const RESEARCH = [
  ["smelting", 13.9],
  ["smelter2", 16.7],
  ["smelter3", 58.3],
] as const;

/** How the piece on a tile stands. */
function said(y: F.Yard, i: number): F.Status {
  const s = F.status(y, i);
  if (!s) throw new Error(`nothing stands at ${i}`);
  return s;
}
/** What a crate on a tile holds of a thing (a shut crate keeps all it takes in its stock). */
const inCrate = (y: F.Yard, at: readonly [number, number], n: F.Item): number =>
  F.held(y.holders, F.holderOf(y, F.at(y, at[0], at[1])), n);
/** A goal's grade III line-hours. */
const lineHours = (g: F.Goal): number =>
  F.ALL_ITEMS.reduce((sum, n) => sum + F.lineHours(n, F.GOALS[g]?.want[n] ?? 0), 0);
/** What a kind that breaks a mix gives a minute at grades I to III. */
const per = (k: F.Kind): number[] => [1, 2, 3].map((g) => F.mixPerMinute(k, g));
/** What makes a thing as planned: the kind, and its recipe's parts by name and counts. */
const planned = (n: F.Item): [string, string[], number[]] => {
  const { kind, recipe } = F.makerOf(n);
  return [F.kindName(kind), recipe?.from.map(F.itemName) ?? [], [...(recipe?.need ?? [])]];
};

/** A bare yard 30 by 20 with all of tier 9 known, a smelter facing east with its box's corner at [4, 6], a shut crate ahead of its way out at [6, 6], and pylons. */
function smelterYard(grade = 1): { y: F.Yard; i: number } {
  const y = bareYard(30, 20, [26, 16], 10);
  const i = put(y, "smelter", [4, 6], 0, grade);
  crate(y, [6, 6], 0, COPPER, 0, true);
  pylons(y);
  return { y, i };
}

describe("the scrap smelter's tables", () => {
  test("is kind 26, after it only what outposts bring, two tiles by two like the breaker, with the breaker's ports: 300,000 Coins, 100 power, 2 smog a thing", () => {
    expect([F.KINDS[26], F.KINDS.slice(27)]).toEqual(["smelter", ["house", "loading", "cartdock"]]);
    expect([F.sizeOf(SMELTER, 0), F.COST[SMELTER], F.DRAW[SMELTER], F.SMOG_OF[SMELTER], F.isGraded(SMELTER)]).toEqual([
      [2, 2],
      300_000,
      100,
      2,
      true,
    ]);
    const y = bareYard(30, 20, [26, 16], 10);
    const [s, b] = [put(y, "smelter", [4, 6], 0), put(y, "breaker", [10, 6], 0)];
    const ports = (i: number): unknown[] => F.outsOf(y, i).map((o) => [o.dx, o.dy, o.way, o.also, o.name]);
    expect(ports(s)).toEqual(ports(b));
    expect(F.KIND_INFO[SMELTER]?.name).toBe("Scrap smelter");
  });

  test("its mix comes after the breaker's: of every 20 salvage, 10 copper, 6 ingots and 4 slag, copper every other one, at the breaker's pace and holding as many", () => {
    expect(F.MIXES.map((m) => m.by)).toEqual(["breaker", "still", "smelter"]);
    const [breaker, smelter] = [F.MIX_OF[F.kind("breaker")], F.MIX_OF[SMELTER]];
    if (!breaker || !smelter) throw new Error("no mix");
    const count = (n: F.Item): number => smelter.gives.filter((g) => g === n).length;
    expect([smelter.from, smelter.gives.length, count(COPPER), count(INGOT), count(SLAG)]).toEqual([
      SALVAGE,
      20,
      10,
      6,
      4,
    ]);
    expect(smelter.gives.every((g, k) => (k % 2 === 0) === (g === COPPER))).toBe(true);
    expect([smelter.work, smelter.holds]).toEqual([breaker.work, breaker.holds]);
    // No glass, no gear: those stay the breaker's alone.
    expect([F.item("glass"), F.item("gear")].map((n) => smelter.gives.includes(n))).toEqual([false, false]);
  });

  test("copper, ingots and slag are planned, worked out and locked as before; the smelter's share is the last way to come by each", () => {
    expect([planned(COPPER), planned(INGOT), planned(SLAG)]).toEqual([
      ["breaker", ["salvage"], [2.5]],
      ["mill", ["ore"], [1]],
      ["breaker", ["salvage"], [20 / 3]],
    ]);
    expect([COPPER, INGOT, SLAG].map((n) => [F.workOf(n), F.itemTier(n)])).toEqual([
      [21, 5],
      [27, 0],
      [21, 5],
    ]);
    // Before the breaker is known, copper's lock says so, as it always has.
    const y = F.create({ seed: 1, tier: 5 });
    expect(F.locked(y.open, { make: COPPER })).toBe("The breaker is not unlocked yet");
    for (const n of [COPPER, INGOT, SLAG]) {
      const last = F.makersOf(n).at(-1);
      const beside = last !== undefined && F.besideOf(n).includes(last);
      expect([F.itemName(n), last && F.kindName(last.by), beside]).toEqual([F.itemName(n), "smelter", true]);
    }
    expect([COPPER, INGOT, SLAG].map((n) => F.kindsMaking(n).map(F.kindName))).toEqual([
      ["breaker", "smelter"],
      ["mill", "breaker", "smelter"],
      ["breaker", "furnace", "smelter"],
    ]);
    // Its share of copper is 1 for every 2 salvage, at 2 of its runs.
    const share = F.besideOf(COPPER).find((r) => r.by === SMELTER);
    expect([share?.need, share?.work]).toEqual([[2], (F.MIX_OF[SMELTER]?.work ?? 0) * 2]);
  });

  test("it gives 100, 150 and 200 things a minute at grades I to III, as the breaker does; the still's are as before", () => {
    expect([per(SMELTER), per(F.kind("breaker")), per(F.kind("still"))]).toEqual([
      [100, 150, 200],
      [100, 150, 200],
      [120, 180, 240],
    ]);
  });

  test("its research comes after tier 9's: the smelter for 25,000 Steel folios once the Steel folio's lesson is done, and its grades on the scale of the furnace's", () => {
    const ids = F.GOALS.map((g) => g.id);
    // Only tier 10's research (`thelongroad.test.ts`) and the plan archive come after it.
    const tens = F.RESEARCH.filter((r) => r.tier === 10).length + 1;
    expect(ids.slice(-3 - tens, -tens)).toEqual(RESEARCH.map(([id]) => id));
    expect(ids.indexOf("smelting")).toBe(ids.indexOf("steelcrates") + 1);
    for (const [id, hours] of RESEARCH) {
      const g = F.goal(id);
      expect([id, F.GOALS[g]?.tier, Math.abs(lineHours(g) / hours - 1) <= 0.02]).toEqual([id, 9, true]);
    }
    const smelting = F.GOALS[F.goal("smelting")];
    expect([smelting?.needs.map((n) => F.GOALS[n]?.id), smelting?.want[F.item("steelfolio")]]).toEqual([
      ["steelfolios"],
      25_000,
    ]);
    // Cheaper than the second-tier furnaces the foundry needs, as dear as its own grades' scale.
    expect(lineHours(F.goal("smelting"))).toBeLessThan(lineHours(F.goal("furnace2")));
    expect([lineHours(F.goal("smelter2")), lineHours(F.goal("smelter3"))]).toEqual([
      lineHours(F.goal("furnace2")),
      lineHours(F.goal("furnace3")),
    ]);
    expect([
      F.create({ seed: 1, tier: 9 }).open.kinds[SMELTER],
      F.create({ seed: 1, tier: 10 }).open.kinds[SMELTER],
    ]).toEqual([0, 3]);
  });
});

describe("the scrap smelter, by the real rules", () => {
  test("fed by a gatherer on salvage, it smelts it and sends its metal ahead, mixed", () => {
    const y = F.create({ land: bareLand(30, 12, [[3, 3, "salvage"]], [26, 6]), tier: 10, seed: 1 });
    put(y, "gatherer", [3, 3], 0);
    const i = put(y, "smelter", [4, 3], 0);
    crate(y, [6, 3], 0, COPPER, 0, true);
    pylons(y);
    until(y, y.tick + 1200);
    const got = [COPPER, INGOT, SLAG].map((n) => inCrate(y, [6, 3], n));
    const all = got.reduce((a, b) => a + b, 0);
    // A gatherer gives 40 salvage a minute at grade I, which the smelter keeps up with.
    expect(Math.abs(all - 80)).toBeLessThanOrEqual(2);
    expect(Math.abs((got[0] ?? 0) - all / 2)).toBeLessThanOrEqual(1);
    expect(["Smelting salvage.", "Waiting for salvage."]).toContain(said(y, i).line);
  });

  test("gives its 20 in its order: 10 copper, 6 ingots and 4 slag, and holds no glass or gear", () => {
    const { y, i } = smelterYard();
    fill(y, i, SALVAGE, 20);
    F.rewire(y);
    until(y, y.tick + 400);
    expect([COPPER, INGOT, SLAG, F.item("glass"), F.item("gear")].map((n) => inCrate(y, [6, 6], n))).toEqual([
      10, 6, 4, 0, 0,
    ]);
    expect(said(y, i).line).toBe("Waiting for salvage.");
  });

  test("with nowhere to send the next thing it stops: nothing ahead, in trouble; facing the depot, its slag, which the depot does not take", () => {
    const y = bareYard(30, 20, [26, 16], 10);
    const lone = put(y, "smelter", [4, 6], 0);
    // Facing the depot's west wall: its way out, the left of its front, hands to the depot's tile.
    const depot = put(y, "smelter", [23, 15], 0);
    expect(F.portTo(y, depot, 0)).toBe(F.at(y, 25, 15));
    pylons(y);
    fill(y, lone, SALVAGE, 8);
    fill(y, depot, SALVAGE, 8);
    F.rewire(y);
    until(y, y.tick + 200);
    expect([said(y, lone).state, said(y, lone).trouble, said(y, lone).line]).toEqual([
      "blocked",
      true,
      "Nowhere to send its copper: nothing is on the tile it points at.",
    ]);
    // Copper, an ingot and copper went in; the fourth, slag, stops it.
    expect([y.depot[COPPER], y.depot[INGOT], said(y, depot).line]).toEqual([
      2,
      1,
      "Slag has nowhere to go: the depot does not take it.",
    ]);
  });

  test("short of power, works as every powered machine does: 20 drawing 2,000 of the depot's 1,000 work 1 tick in 2", () => {
    // A yard past tier 9: its depot makes 1,000 power ("Power for the town").
    const y = bareYard(40, 20, [36, 16], 10);
    const at: [number, number][] = Array.from({ length: 20 }, (_, k) => [2 + (k % 5) * 4, 2 + Math.floor(k / 5) * 4]);
    for (const [x, z] of at) {
      fill(y, put(y, "smelter", [x, z], 0), SALVAGE, 400);
      crate(y, [x + 2, z], 0, COPPER, 0, true);
    }
    pylons(y);
    F.rewire(y);
    expect([F.power(y).supply, F.power(y).demand, F.power(y).speed]).toEqual([1000, 2000, 50]);
    until(y, y.tick + 1200);
    const made = at.reduce(
      (s, [x, z]) => s + [COPPER, INGOT, SLAG].reduce((t, n) => t + inCrate(y, [x + 2, z], n), 0),
      0,
    );
    // 20 smelters for 1,200 ticks at 1 every 6 would give 4,000; at 1,000 of 2,000, 2,000, give or take one each.
    expect(Math.abs(made - 2000)).toBeLessThanOrEqual(20);
    expect(said(y, F.at(y, 2, 2)).line).toBe("Smelting salvage, at 50% of its pace: the yard is short of power.");
  });

  test("makes 2 smog on its plot for each thing it gives, and the yard counts what it makes and needs: 50 copper, 30 ingots, 20 slag of 100 salvage", () => {
    const { y, i } = smelterYard();
    while (y.tick % 100 !== 1) F.step(y);
    fill(y, i, SALVAGE, 8);
    F.rewire(y);
    until(y, y.tick + 49);
    expect(y.smog.made[0]).toBe(16);
    fill(y, i, SALVAGE, 8);
    const [made, needed] = [F.counts(), F.counts()];
    F.flow(y, made, needed);
    expect([made[COPPER], made[INGOT], made[SLAG], needed[SALVAGE]]).toEqual([50, 30, 20, 100]);
    expect([F.smogRate(y, i), F.madeOn(y, 0)]).toEqual([200, 200]);
  });

  test("kept and read back mid-mix, it keeps its place in its order and its work, at the version a yard without it would have", () => {
    const { y, i } = smelterYard();
    fill(y, i, SALVAGE, 8);
    F.rewire(y);
    until(y, y.tick + 21);
    const text = F.encode(y);
    const back = F.decode(text, y.land);
    if (!back) throw new Error("it does not read back");
    const r = F.holderOf(back, i);
    expect([F.check(back), back.holders.mix[r], back.holders.work[r]]).toEqual([
      F.check(y),
      y.holders.mix[F.holderOf(y, i)],
      y.holders.work[F.holderOf(y, i)],
    ]);
    const plain = bareYard(30, 20, [26, 16], 10);
    expect(JSON.parse(text).v).toBe(JSON.parse(F.encode(plain)).v);
  });
});

describe("the staged smelting yard", () => {
  test("two gatherers III on salvage feed a smelter III: in 10 minutes 1,590 things into its crate, half of them copper", () => {
    const y = stagedYard();
    const i = F.at(y, SMELTS[0], SMELTS[1]);
    expect([y.open.tier, y.open.kinds[SMELTER], F.litAt(y, i)]).toEqual([9, 3, true]);
    until(y, y.tick + 6000);
    // Two gatherers III give 80 salvage a minute each; the smelter III could smelt 200.
    expect([COPPER, INGOT, SLAG].map((n) => inCrate(y, BIN, n))).toEqual([795, 477, 318]);
    expect(said(y, i).line).toBe("Waiting for salvage.");
  });

  test("into the depot, its line stops at the first slag, which the depot does not take, and then the smelter", () => {
    const y = stagedYard(false);
    const i = F.at(y, SMELTS[0], SMELTS[1]);
    until(y, y.tick + 6000);
    expect([y.depot[COPPER], y.depot[INGOT], y.depot[SLAG]]).toEqual([2, 1, 0]);
    expect([said(y, i).state, said(y, i).line]).toEqual(["waiting", "Waiting: no room ahead for its copper."]);
  });
});

const AT0 = 1_800_000_000_000;
const ctx = (now: number): Ctx => ({
  now,
  player: { id: "p", guest: false },
  seed: 9,
  room: 0,
  awards: [],
  postcards: {},
});

describe("Leaf's copy and the page's", () => {
  test("a smelter fed from a crate, tended by Leaf across 24 hours away and run on by the page, gives one check all the way", () => {
    const { y: start, i } = smelterYard(3);
    // An open crate behind its back, handing its salvage on as fast as the smelter takes it.
    crate(start, [3, 6], 0, SALVAGE, 1500);
    F.rewire(start);
    const text = F.encode(start);
    const [leaf, page] = [F.decode(text, start.land), F.decode(text, start.land)];
    if (!leaf || !page) throw new Error("does not read back");
    leaf.at = AT0;
    leaf.seen = F.here(leaf);
    page.seen = F.here(page);
    const marks = [
      ...Array.from({ length: 12 }, (_, m) => (m + 1) * 60_000),
      ...Array.from({ length: 24 }, (_, h) => (h + 1) * 3_600_000),
    ];
    for (const after of marks) {
      for (let further = true; further;) {
        let left = 7777;
        further = F.FACTORY.tend?.(leaf, ctx(AT0 + after), () => left-- > 0) ?? false;
      }
      F.stepTo(page, leaf.tick);
      expect([after, F.check(page)]).toEqual([after, F.check(leaf)]);
    }
    // Its 1,500 salvage became 750 copper, 450 ingots and 300 slag.
    expect([COPPER, INGOT, SLAG].map((n) => inCrate(leaf, [6, 6], n))).toEqual([750, 450, 300]);
    expect(said(leaf, i).line).toBe("Waiting for salvage.");
  }, 120_000);
});

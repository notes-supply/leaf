/**
 * Tier 9, the furnace: its tables in line-hours and by the pacing model; its lessons, each teaching one
 * new thing and unlocking the next; coal, gathered as any deposit and lying on the fourth ring's six
 * plots alone; the air works, which makes oxygen from power alone, with power, short of it and without;
 * the blast furnace, its two recipes, its slag by a way out of its own, and its stopping while that slag
 * cannot leave; tier 9's goods, makeable on the guild land, asked for on the board and worth what their
 * work is; a yard with tier 9's pieces kept and read back as itself at the version it had; and a yard
 * past the foundry, at tier 10, which no table has, as tier 9.
 */
import { describe, expect, test } from "bun:test";

import { estimate } from "../pace/estimate.ts";
import * as F from "../src/index.ts";
import { NO_POWER } from "../src/kinds/say.ts";
import { sidesTaken } from "../src/wire.ts";
import {
  AIRWORKS,
  ANNEALED,
  AT,
  COAL,
  COPPER,
  feedSteel,
  FURNACE,
  furnaceYard,
  inCrate,
  METAL_OUT,
  OXYGEN,
  SLAG,
  SLAG_OUT,
  STEEL,
} from "./furnace.ts";
import { factoryGoals, factoryItems, factoryResearch } from "./goals.ts";
import { bareLand } from "./land.ts";
import { bareYard, crate, fill, put, pylons, until } from "./launch.ts";
import { must } from "./yards.ts";

/** Tier 9's goals in the line-hours the tables were tuned to, as the planner counts them. */
const HOURS: readonly (readonly [string, number])[] = [
  ["coal", 0.125],
  ["air", 0.42],
  ["steel", 0.83],
  ["annealing", 0.83],
  ["girders", 0.42],
  ["cables", 0.42],
  ["turbines", 0.56],
  ["steelfolios", 0.56],
  ["foundry", 5],
  ["bridge", 35],
  ["townpower", 40],
  ["tower", 70],
  // The research at half what it was tuned to, since 12-12 (the late game's research costs half).
  ["airworks2", 11.1],
  ["airworks3", 38.9],
  ["furnace2", 16.7],
  ["furnace3", 58.3],
  ["mains", 34.7],
  ["morehooks", 33.3],
  ["steelcrates", 33.3],
];
/** The lessons, in their order, and the one new thing each wants. */
const LESSONS = [
  ["coal", "coal"],
  ["air", "oxygen"],
  ["steel", "steel"],
  ["annealing", "annealed"],
  ["girders", "girder"],
  ["cables", "cable"],
  ["turbines", "turbine"],
  ["steelfolios", "steelfolio"],
] as const;
const NINE = ["coal", "oxygen", "steel", "annealed", "girder", "cable", "turbine", "steelfolio"] as const;

/** How the piece on a tile stands, as every screen says it. */
function said(y: F.Yard, i: number): F.Status {
  const s = F.status(y, i);
  if (!s) throw new Error(`nothing stands at ${i}`);
  return s;
}
/** What a yard makes and needs a minute, as it stands (`flow`). */
function flows(y: F.Yard): { made: F.Counts; needed: F.Counts } {
  const [made, needed] = [F.counts(), F.counts()];
  F.flow(y, made, needed);
  return { made, needed };
}

/** What makes a thing, as the planner has it: the kind, and the parts of its recipe by name. */
const makerOfNamed = (n: F.Item): [string, string[]] => {
  const { kind, recipe } = F.makerOf(n);
  return [F.kindName(kind), recipe?.from.map(F.itemName) ?? []];
};
/** How many of a thing a count holds. */
const countOf = (c: F.Counts, n: F.Item): number => c[n] ?? 0;
/** A thing's worth for each tick of work in it. */
const worthRate = (n: F.ItemName): number => (F.ITEM_INFO[F.item(n)]?.worth ?? 0) / F.workOf(F.item(n));
/** The mean of some things' worth for each tick of work in them. */
const meanRate = (ns: readonly F.ItemName[]): number => ns.reduce((s, n) => s + worthRate(n), 0) / ns.length;
/** Whether a thing is one of tier 9's. */
const ofNine = (n: F.Item): boolean => NINE.some((m) => F.item(m) === n);

/** A goal's grade III line-hours: each thing it wants, as the planner counts it. */
const lineHours = (g: F.Goal): number =>
  F.ALL_ITEMS.reduce((sum, n) => sum + F.lineHours(n, F.GOALS[g]?.want[n] ?? 0), 0);
/** A tier's line-hours, its nodes' and its research's. */
/** Tier 9 research added since the tier itself: scrap smelting and its grades (`smelter.test.ts`), counted apart. */
const LATER: ReadonlySet<string> = new Set(["smelting", "smelter2", "smelter3"]);
/** The tier's own goals, but those added since: tier 9's above and the reactor's (`reactor.test.ts`), and tier 8's plan archive. */
const ownOf = (tier: number): F.Goal[] =>
  factoryGoals.filter(
    (g) =>
      F.GOALS[g]?.tier === tier &&
      !LATER.has(F.GOALS[g]?.id ?? "") &&
      F.GOALS[g]?.id !== "planarchive" &&
      F.GOALS[g]?.id !== "reactor" &&
      // The order clerk, a convenience off every commission's path, at tier 8's cheapest since 14-12.
      F.GOALS[g]?.id !== "clerk",
  );
function tierHours(tier: number): { nodes: number; research: number } {
  const goals = ownOf(tier);
  const sum = (node: boolean): number =>
    goals.filter((g) => F.isNode(g) === node).reduce((s, g) => s + lineHours(g), 0);
  return { nodes: sum(true), research: sum(false) };
}
/** Everything a yard with these goals done could make on the guild land with every plot of it owned. */
const makeableWith = (goals: readonly F.Goal[]): string[] =>
  F.makeableOn(
    F.LAND,
    F.openOf(goals),
    F.LAND.plots.map((p) => p.plot),
  ).map(F.itemName);

describe("tier 9's tables", () => {
  test("every node and piece of research is in the line-hours it was tuned to, by the planner, within 2%", () => {
    const nine = ownOf(9).map((g) => F.GOALS[g]?.id ?? "");
    expect(nine).toEqual(HOURS.map(([id]) => id));
    for (const [id, hours] of HOURS) {
      const got = lineHours(F.goal(id));
      expect([id, Math.abs(got / hours - 1) <= 0.02 ? hours : got]).toEqual([id, hours]);
    }
    expect([F.TIERS[9]?.name, F.tierName(9)]).toEqual(["The furnace", "Tier 9: The furnace"]);
  });

  test("its nodes take 150 to 180 line-hours, about 1.4 times tier 8's, and its research 225 to 250, about tier 8's without the order clerk", () => {
    const [eight, nine] = [tierHours(8), tierHours(9)];
    console.log(
      `line-hours, nodes and research: tier 8 ${eight.nodes.toFixed(1)} and ${eight.research.toFixed(1)}; tier 9 ${nine.nodes.toFixed(1)} and ${nine.research.toFixed(1)}`,
    );
    expect(nine.nodes).toBeGreaterThan(150);
    expect(nine.nodes).toBeLessThan(180);
    expect(nine.research).toBeGreaterThan(225);
    expect(nine.research).toBeLessThan(250);
    expect(nine.nodes / eight.nodes).toBeGreaterThan(1.35);
    // Halved on 12-12 where tier 8's was not, it was 0.7 of tier 8's with the clerk's 200,000 Star in it; without the clerk,
    // counted apart since 14-12, about the same.
    expect(nine.research / eight.research).toBeGreaterThan(1);
    expect(nine.research / eight.research).toBeLessThan(1.15);
  });

  test("the planner's estimate from tier 9's opening is 0.75 times tier 8's: the research its commission waits on, halved on 12-12 where tier 8's was not", () => {
    const [eight, nine] = [estimate(8), estimate(9)];
    console.log(`the planner's estimate: tier 8 ${eight.minutes} minutes, tier 9 ${nine.minutes}`);
    // Tuned to 1.5 times; tier 9's research at half since 12-12, so its commission waits on half as long.
    expect(nine.minutes / eight.minutes).toBeCloseTo(0.75, 5);
    expect(nine.rows.map((r) => r.goal)).toEqual([
      ...LESSONS.map(([id]) => id),
      "foundry",
      "furnace2",
      "airworks2",
      "mains",
    ]);
  });

  test("its goals come after every goal there was: its nodes after the line grades', its research after the order clerk's, and only scrap smelting's after it", () => {
    const ids = factoryGoals.map((g) => F.GOALS[g]?.id);
    expect(ids.indexOf("coal")).toBe(ids.indexOf("rollers") + 1);
    const research = ids.indexOf("airworks2");
    expect(ids.slice(research, research + 7)).toEqual(HOURS.slice(-7).map(([id]) => id));
    expect(research).toBe(ids.indexOf("clerk") + 1);
    // After them only what was put on the end since: scrap smelting's, tier 10's (`thelongroad.test.ts`), the plan archive, Overclocking.
    expect(ids.slice(research + 7)).toEqual([
      ...LATER,
      ...factoryResearch.filter((r) => r.tier === 10).map((r) => r.id),
      "planarchive",
      "overclocking",
      "reactor",
    ]);
  });

  test("the air works and the blast furnace are kinds 24 and 25, with sizes two tiles by two and three by three", () => {
    expect(F.KINDS.slice(24, 26)).toEqual(["airworks", "furnace"]);
    expect([F.sizeOf(AIRWORKS, 0), F.sizeOf(FURNACE, 0)]).toEqual([
      [2, 2],
      [3, 3],
    ]);
    expect([AIRWORKS, FURNACE].map((k) => [F.COST[k], F.DRAW[k], F.isGraded(k), F.highest(F.openOf([]), k)])).toEqual([
      [100_000, 100, true, 0],
      [250_000, 120, true, 0],
    ]);
  });

  test("its eight things are at the end of the list, but for tier 10's steel hull, within the depths a thing may have", () => {
    // Before the loads, one for each thing from the ground and seam size (`SEAMS`), and the reactor's two after them.
    const things = factoryItems.slice(0, factoryItems.length - F.GROUND.length * F.SEAM_SIZES.length - 2);
    expect([things.slice(-9, -1), things.slice(-1)]).toEqual([[...NINE], ["steelhull"]]);
    expect(NINE.map((n) => F.ITEM_INFO[F.item(n)]?.step)).toEqual([0, 1, 2, 2, 3, 3, 4, 4]);
    expect(F.ITEM_COUNT).toBeLessThan(F.NONE);
    // Oxygen is worth nothing, but the town takes it (not `unsold`), and the board never asks for it.
    const o = F.ITEM_INFO[OXYGEN];
    expect([F.isFolio(F.item("steelfolio")), o?.unsold, o?.noAsk, o?.worth, F.ARRIVAL[OXYGEN]]).toEqual([
      true,
      undefined,
      true,
      0,
      0,
    ]);
  });

  test("no goal of any tier asks for a thing the depot does not take, so every one can be finished by delivering", () => {
    const refused = F.ALL_GOALS.filter(F.isNode).flatMap((g) =>
      F.ALL_ITEMS.filter((n) => (F.GOALS[g]?.want[n] ?? 0) > 0 && F.ITEM_INFO[n]?.unsold === true).map(
        (n) => `${F.GOALS[g]?.id}: ${F.itemName(n)}`,
      ),
    );
    expect(refused).toEqual([]);
  });

  test("each recipe, by its machine, its parts and its ticks; each after every older recipe of its machine, and none with parts all found in another's of its machine", () => {
    const recipes = NINE.slice(1).map((n) => {
      const r = F.RECIPE[F.item(n)];
      return [
        n,
        F.kindName(r?.by ?? FURNACE),
        r?.from.map(F.itemName),
        r?.need,
        r?.ticks,
        F.ITEM_INFO[r?.also ?? F.NONE]?.many,
      ];
    });
    expect(recipes).toEqual([
      ["oxygen", "airworks", [], [], 20, undefined],
      ["steel", "furnace", ["ingot", "coal", "oxygen"], [2, 2, 1], 40, "slag"],
      ["annealed", "furnace", ["copper", "coal"], [2, 1], 40, undefined],
      ["girder", "bench", ["steel", "frame"], [2, 1], 20, undefined],
      ["cable", "bench", ["annealed", "varnish"], [2, 1], 20, undefined],
      ["turbine", "workshop", ["girder", "coil", "gear"], [1, 1, 2], 40, undefined],
      ["steelfolio", "workshop", ["girder", "cable", "lattice"], [1, 1, 1], 40, undefined],
    ]);
    for (const n of NINE.slice(1)) {
      const r = F.RECIPE[F.item(n)];
      if (!r) throw new Error(`no recipe for ${n}`);
      const mine = F.RECIPES_N.filter((o) => o.by === r.by && !F.ITEM_INFO[o.out]?.equipment);
      const at = mine.indexOf(r);
      // After every older recipe of its machine: the older ones all come before tier 9's, and only tier 10's and the reactor's rod after.
      expect(mine.slice(at + 1).every((o) => ofNine(o.out) || F.itemTier(o.out) === 10 || o.out === F.ROD)).toBe(true);
      for (const o of mine)
        if (o !== r && o.from.length > 0)
          expect([n, F.itemName(o.out), o.from.every((p) => r.from.includes(p))]).toEqual([
            n,
            F.itemName(o.out),
            false,
          ]);
    }
  });

  test("steel is planned from a blast furnace and slag still from a breaker, which a furnace makes beside its steel too", () => {
    expect([makerOfNamed(STEEL), makerOfNamed(OXYGEN), makerOfNamed(SLAG)]).toEqual([
      ["furnace", ["ingot", "coal", "oxygen"]],
      ["airworks", []],
      ["breaker", ["salvage"]],
    ]);
    expect(F.kindsMaking(SLAG).map(F.kindName)).toEqual(["breaker", "furnace", "smelter"]);
    expect(F.makersOf(SLAG).map((r) => F.itemName(r.out))).toEqual(["slag", "steel", "slag"]);
    // What slag and what is made of it count as, and where they are made, are as before: gravel by a mill.
    expect([F.workOf(SLAG), F.workOf(F.item("gravel")), F.itemTier(SLAG), F.itemTier(F.item("gravel"))]).toEqual([
      21, 33, 5, 5,
    ]);
    expect([1, 2, 3].map((g) => F.makes(FURNACE, g, F.RECIPE[STEEL] ?? null))).toEqual([15, 22.5, 30]);
    expect([1, 2, 3].map((g) => F.makes(AIRWORKS, g, F.RECIPE[OXYGEN] ?? null))).toEqual([30, 45, 60]);
  });
});

describe("tier 9's lessons", () => {
  test("are projects, each needing the one before and wanting one new thing, which the one before unlocks: the next lesson's thing is makeable only once it is done", () => {
    const below = F.goalsBelow(9);
    for (const [k, [id, thing]] of LESSONS.entries()) {
      const g = F.goal(id);
      const info = F.GOALS[g];
      expect([id, info?.kind, info?.tier, info?.needs.map((n) => F.GOALS[n]?.id)]).toEqual([
        id,
        "project",
        9,
        k === 0 ? [] : [LESSONS[k - 1]?.[0]],
      ]);
      expect(F.ALL_ITEMS.filter((n) => (info?.want[n] ?? 0) > 0).map(F.itemName)).toEqual([thing]);
      const done = [...below, ...LESSONS.slice(0, k).map(([l]) => F.goal(l))];
      // Its thing can be made once the lessons before it are done, and not before the last of them.
      expect([id, makeableWith(done).includes(thing)]).toEqual([id, true]);
      if (k > 0) expect([id, makeableWith(done.slice(0, -1)).includes(thing)]).toEqual([id, false]);
    }
    // At tier 9's opening the yard may make coal where it owns some, and nothing else of tier 9's.
    expect(NINE.filter((n) => makeableWith(below).includes(n))).toEqual(["coal"]);
  });

  test("the foundry closes the tier: it needs the last lesson and the research a yard making its goods needs, pays 500,000, and finishing it opens tier 10", () => {
    const g = F.goal("foundry");
    const info = F.GOALS[g];
    expect([info?.kind, info?.pay, info?.needs.map((n) => F.GOALS[n]?.id)]).toEqual([
      "commission",
      500_000,
      ["steelfolios", "furnace2", "airworks2", "mains"],
    ]);
    const all = F.goalsBelow(10);
    expect([F.openOf(all).tier, F.openOf(all.filter((x) => x !== g)).tier]).toEqual([10, 9]);
    // The long works pay the most of any tier's, the last 1.5 times the sky road.
    const pays = ["bridge", "townpower", "tower"].map((id) => F.GOALS[F.goal(id)]?.pay);
    expect(pays).toEqual([2_000_000, 3_500_000, 9_000_000]);
    expect((pays[2] ?? 0) / (F.GOALS[F.goal("skyroad")]?.pay ?? 1)).toBe(1.5);
  });

  test("its research is paid in Steel folios, the dearest with Star folios too, each needing the Steel folio's lesson or the grade below; it unlocks the two machines' grades and one step each of the depot, the board and a crate", () => {
    const research = factoryResearch.filter((r) => r.tier === 9);
    for (const r of research) expect([r.id, (r.cost.steelfolio ?? 0) > 0]).toEqual([r.id, true]);
    const y = F.create({ seed: 1, tier: 10 });
    // Past tier 9 the depot makes 1,000, "Power for the town"'s step past the heavier main's (12-12).
    expect([y.open.kinds[AIRWORKS], y.open.kinds[FURNACE], y.open.depot, y.open.hooks, y.open.crate]).toEqual([
      3, 3, 1000, 9, 4096,
    ]);
    // At tier 9's opening a crate holds the first launch's 3,072 (12-12).
    const before = F.create({ seed: 1, tier: 9 });
    expect([before.open.depot, before.open.hooks, before.open.crate]).toEqual([500, 8, 3072]);
    expect(F.unlockedBy(F.goal("mains"), F.LAND).map((u) => u.says)).toEqual([
      "The depot makes 750 power, up from 500.",
    ]);
  });
});

describe("coal", () => {
  test("lies on the fourth ring's six plots and nowhere else, 120 tiles", () => {
    const by = new Map<string, number>();
    F.LAND.deposit.forEach((d, i) => {
      if (d !== COAL) return;
      const id = F.LAND.plots[F.LAND.plot[i] ?? 0]?.id ?? "";
      by.set(id, (by.get(id) ?? 0) + 1);
    });
    expect([...by].toSorted(([a], [b]) => a.localeCompare(b))).toEqual([
      ["barrows", 24],
      ["downs", 24],
      ["levels", 24],
      ["moor", 24],
      ["shards", 12],
      ["shingle", 12],
    ]);
  });

  test("is gathered as stone is: a gatherer on it gives one every 15 ticks at grade I", () => {
    const y = F.create({
      land: bareLand(
        20,
        10,
        [
          [3, 3, "coal"],
          [3, 6, "stone"],
        ],
        [15, 5],
      ),
      tier: 9,
      seed: 1,
    });
    for (const z of [3, 6]) {
      put(y, "gatherer", [3, z], 0);
      crate(y, [4, z], 0, COAL, 0, true);
    }
    pylons(y);
    until(y, y.tick + 600);
    const [coal, stone] = [inCrate(y, [4, 3], COAL), inCrate(y, [4, 6], F.item("stone"))];
    expect([coal, stone, Math.abs(coal - 40) <= 1]).toEqual([stone, coal, true]);
    expect(said(y, F.at(y, 3, 3)).line).toBe("Gathering coal.");
    expect([1, 2, 3, 4].map((g) => F.gathers(COAL, g))).toEqual([1, 2, 3, 4].map((g) => F.gathers(F.item("stone"), g)));
  });
});

describe("the air works", () => {
  test("takes nothing in on any tile, and hands its oxygen out of the left tile of its front", () => {
    const y = bareYard(30, 20, [26, 16], 10);
    const i = put(y, "airworks", [4, 4], 0);
    const tiles = F.tilesAt(AIRWORKS, 4, 4, 0, y.land.w, y.land.h);
    expect(tiles.map((t) => sidesTaken(y, t))).toEqual([0, 0, 0, 0]);
    expect(F.ALL_ITEMS.filter((n) => F.wants(y, i, n))).toEqual([]);
    expect(F.outsOf(y, i).map((o) => [o.dx, o.dy, o.also, o.name])).toEqual([
      [1, 0, false, "north end of the east side"],
    ]);
    expect(F.portTo(y, i, 0)).toBe(F.at(y, 6, 4));
  });

  test("with power, makes 1 oxygen every 20 ticks at grade I, 30 a minute, into what stands ahead; and says so", () => {
    const y = bareYard(30, 20, [26, 16], 10);
    const i = put(y, "airworks", [2, 2], 0);
    crate(y, [4, 2], 0, OXYGEN, 0, true);
    pylons(y);
    until(y, y.tick + 600);
    const first = inCrate(y, [4, 2], OXYGEN);
    until(y, y.tick + 600);
    expect([Math.abs(first - 30) <= 1, inCrate(y, [4, 2], OXYGEN) - first]).toEqual([true, 30]);
    expect([said(y, i).state, said(y, i).line]).toEqual(["working", "Making oxygen from power alone."]);
    const f = flows(y);
    expect([f.made[OXYGEN], F.ALL_ITEMS.filter((n) => (f.needed[n] ?? 0) > 0)]).toEqual([30, []]);
  });

  test("where power does not reach, makes nothing and says so, in trouble", () => {
    const y = bareYard(40, 20, [36, 16], 10);
    const i = put(y, "airworks", [3, 3], 0);
    crate(y, [5, 3], 0, OXYGEN, 0);
    until(y, y.tick + 600);
    expect(F.litAt(y, i)).toBe(false);
    expect([inCrate(y, [5, 3], OXYGEN), said(y, i).state, said(y, i).trouble, said(y, i).line]).toEqual([
      0,
      "unpowered",
      true,
      NO_POWER,
    ]);
  });

  test("short of power, works as every powered machine does: 20 drawing 2,000 of the depot's 1,000 work 1 tick in 2", () => {
    // A yard past tier 9: its depot makes 1,000 power ("Power for the town").
    const y = bareYard(40, 20, [36, 16], 10);
    // In four rows, clear of the tiles the pylons stand on (every fourth across and down, from 1).
    const at: [number, number][] = Array.from({ length: 20 }, (_, k) => [2 + (k % 5) * 4, 2 + Math.floor(k / 5) * 4]);
    for (const [x, z] of at) {
      put(y, "airworks", [x, z], 0);
      crate(y, [x + 2, z], 0, OXYGEN, 0, true);
    }
    pylons(y);
    expect(at.map(([x, z]) => F.litAt(y, F.at(y, x, z))).every(Boolean)).toBe(true);
    expect([F.power(y).supply, F.power(y).demand, F.power(y).speed]).toEqual([1000, 2000, 50]);
    until(y, y.tick + 2000);
    const made = at.reduce((s, [x, z]) => s + inCrate(y, [x + 2, z], OXYGEN), 0);
    // 20 air works for 2,000 ticks at 1 every 20 would make 2,000; at 1,000 of 2,000, 1,000, give or take one each.
    expect(Math.abs(made - 1000)).toBeLessThanOrEqual(20);
    expect(said(y, F.at(y, 2, 2)).line).toBe(
      "Making oxygen from power alone, at 50% of its pace: the yard is short of power.",
    );
  });

  test("stopped with nowhere to send its oxygen when nothing is ahead; facing the depot, it hands it in for nothing, and it counts toward Oxygen for a blast furnace", () => {
    // Every goal below tier 9 done, Black rock finished, A lot of air in hand.
    const y = bareYard(30, 20, [26, 16], 9);
    must(y, { do: "take", node: "coal" });
    F.deliver(y, COAL, F.GOALS[F.goal("coal")]?.want[COAL] ?? 0);
    must(y, { do: "take", node: "air" });
    const i = put(y, "airworks", [2, 2], 0);
    // Facing the depot's west wall: its way out, the left of its front, hands to the depot's tile.
    const j = put(y, "airworks", [23, 15], 0);
    expect(F.portTo(y, j, 0)).toBe(F.at(y, 25, 15));
    pylons(y);
    const till = y.till;
    until(y, y.tick + 600);
    expect([said(y, i).state, said(y, i).line]).toEqual([
      "blocked",
      "Nowhere to send its oxygen. The tile to the east is empty.",
    ]);
    expect([said(y, j).state, F.wants(y, F.at(y, 26, 16), OXYGEN)]).toEqual(["working", true]);
    const got = y.got[F.goal("air")]?.[OXYGEN] ?? 0;
    expect(Math.abs(got - 30)).toBeLessThanOrEqual(1);
    expect(y.till).toBe(till);
  });
});

describe("the blast furnace", () => {
  test("takes parts even on the left of its front, keeping the middle for metal and the right for slag", () => {
    const { y, i } = furnaceYard();
    expect(F.outsOf(y, i).map((o) => [o.dx, o.dy, o.also, o.name])).toEqual([
      [1, 0, false, "middle of the east side"],
      [1, 1, true, "south end of the east side"],
    ]);
    const tiles = F.tilesAt(FURNACE, AT[0], AT[1], 0, y.land.w, y.land.h);
    const sides = tiles.reduce((n, t) => n + [0, 1, 2, 3].filter((w) => (sidesTaken(y, t) >> w) & 1).length, 0);
    const front = tiles.filter((t) => sidesTaken(y, t) & 1);
    expect([sides, front]).toEqual([10, [i + 1 - y.land.w]]);
    expect((["ingot", "coal", "oxygen", "copper"] as const).map((n) => F.wants(y, i, F.item(n)))).toEqual([
      true,
      true,
      true,
      true,
    ]);
  });

  test("makes steel from 2 ingots, 2 coal and 1 oxygen in 40 ticks at grade I, its slag beside it by its own way out", () => {
    const { y, i } = furnaceYard();
    feedSteel(y, i, 2);
    F.rewire(y);
    until(y, y.tick + 81);
    expect([inCrate(y, METAL_OUT, STEEL), inCrate(y, SLAG_OUT, SLAG), inCrate(y, METAL_OUT, SLAG)]).toEqual([2, 2, 0]);
    const r = F.holderOf(y, i);
    expect(F.ALL_ITEMS.filter((n) => F.held(y.holders, r, n) > 0)).toEqual([]);
  });

  test("makes annealed copper from 2 copper and 1 coal, with nothing beside it", () => {
    const { y, i } = furnaceYard();
    must(y, { do: "recipe", x: AT[0], y: AT[1], item: "annealed" });
    fill(y, i, COPPER, 4);
    fill(y, i, COAL, 2);
    until(y, y.tick + 81);
    expect([inCrate(y, METAL_OUT, ANNEALED), inCrate(y, SLAG_OUT, SLAG)]).toEqual([2, 0]);
  });

  test("stops while its slag cannot leave: it holds it, begins nothing though it has the parts, and says so, in trouble; once it can leave, it goes on", () => {
    const { y, i } = furnaceYard(1, false);
    feedSteel(y, i, 2);
    F.rewire(y);
    until(y, y.tick + 300);
    const r = F.holderOf(y, i);
    expect([inCrate(y, METAL_OUT, STEEL), y.holders.also[r], y.holders.making[r], y.holders.out[r]]).toEqual([
      1,
      SLAG,
      F.NONE,
      F.NONE,
    ]);
    expect(F.held(y.holders, r, F.item("ingot"))).toBe(2);
    const s = said(y, i);
    expect([s.state, s.trouble, s.line]).toEqual([
      "blocked",
      true,
      "Stopped: its slag cannot leave at the south end of the east side. It makes nothing more until it does.",
    ]);
    crate(y, SLAG_OUT, 0, SLAG, 0, true);
    until(y, y.tick + 81);
    expect([inCrate(y, METAL_OUT, STEEL), inCrate(y, SLAG_OUT, SLAG), y.holders.also[r]]).toEqual([2, 2, F.NONE]);
  });

  test("the yard counts what it makes and needs a minute, its slag too: 15 steel and 15 slag of 30 ingots, 30 coal and 15 oxygen at grade I", () => {
    const { y, i } = furnaceYard();
    feedSteel(y, i, 1);
    F.rewire(y);
    F.step(y);
    const f = flows(y);
    expect([countOf(f.made, STEEL), countOf(f.made, SLAG)]).toEqual([15, 15]);
    expect([countOf(f.needed, F.item("ingot")), countOf(f.needed, COAL), countOf(f.needed, OXYGEN)]).toEqual([
      30, 30, 15,
    ]);
  });
});

describe("tier 9's goods", () => {
  test("are worth about 0.09 Coins a tick of their work, above tier 8's goods on the whole, the folio less, as each tier's", () => {
    const [rate, mean] = [worthRate, meanRate];
    const goods = ["steel", "annealed", "girder", "cable", "turbine"] as const;
    for (const n of goods) expect([n, rate(n) > 0.075 && rate(n) < 0.125]).toEqual([n, true]);
    expect(mean(goods)).toBeGreaterThan(mean(["cell", "hull", "fuel"]));
    expect(rate("steelfolio")).toBeLessThan(mean(goods));
    expect(rate("steelfolio")).toBeGreaterThan(rate("star"));
  });

  test("are of tier 9, coal of any tier where it lies; each is makeable on the guild land once tier 9 is done", () => {
    expect(NINE.map((n) => F.itemTier(F.item(n)))).toEqual([0, 9, 9, 9, 9, 9, 9, 9]);
    const all = makeableWith(F.goalsBelow(10));
    expect(NINE.filter((n) => !all.includes(n))).toEqual([]);
  });

  test("the board may ask for each good, two ways each, and for coal from a tier that asks for things off the ground; never for oxygen", () => {
    const y = F.create({ seed: 4, tier: 10 });
    y.plots = F.LAND.plots.map((p) => p.plot);
    const asked = new Set(F.askable(y).map(F.itemName));
    for (const n of ["steel", "annealed", "girder", "cable", "turbine", "steelfolio", "coal"] as const) {
      expect([n, asked.has(n), F.ASKS[n]?.length]).toEqual([n, true, 2]);
    }
    expect([asked.has("oxygen"), F.ASKS.oxygen]).toEqual([false, undefined]);
    // A tier 9 board asks for things two machines deep or more: never coal, never oxygen.
    const drawn = new Set(
      Array.from({ length: 300 }, () => F.fresh(y, 5)).flatMap((o) => F.ALL_ITEMS.filter((k) => (o.want[k] ?? 0) > 0)),
    );
    expect([drawn.has(COAL), drawn.has(OXYGEN), drawn.has(STEEL), drawn.has(F.item("turbine"))]).toEqual([
      false,
      false,
      true,
      true,
    ]);
  });
});

describe("a yard with tier 9's pieces", () => {
  test("is kept at the version it would have without them, reads back as itself, and its furnace keeps its slag ready and its air works its oxygen", () => {
    const { y, i } = furnaceYard(1, false);
    const aw = put(y, "airworks", [2, 2], 0);
    feedSteel(y, i, 2);
    F.rewire(y);
    until(y, y.tick + 300);
    const text = F.encode(y);
    const back = F.decode(text, y.land);
    if (!back) throw new Error("it does not read back");
    expect(F.check(back)).toBe(F.check(y));
    expect(F.encode(back)).toBe(text);
    const r = F.holderOf(back, i);
    expect([back.holders.also[r], back.holders.out[F.holderOf(back, aw)]]).toEqual([SLAG, OXYGEN]);
    // The same yard without the furnace and the air works is kept at the same version.
    const plain = furnaceYard(1, false).y;
    must(plain, { do: "remove", x: AT[0], y: AT[1] });
    expect(JSON.parse(text).v).toBe(JSON.parse(F.encode(plain)).v);
  });
});

describe("a yard past the foundry, at tier 10", () => {
  test("is at the long road, whose goals are ready, none in hand by itself (`thelongroad.test.ts`)", () => {
    const y = F.create({ seed: 2, tier: 10 });
    const ready = factoryGoals.filter((g) => F.ready(y.open, g)).map((g) => F.GOALS[g]?.id);
    expect([y.open.tier, F.tierName(10), y.hand, ready]).toEqual([10, "Tier 10: The long road", -1, ["hullplates"]]);
  });
});

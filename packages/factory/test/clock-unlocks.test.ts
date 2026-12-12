/**
 * The clock's unlocks: the drawing board lets a piece's clock go below 100%; Overclocking, tier 7's
 * newest research, lets it go above and gives every yard 6 overclock slots; Three more lights gives 6
 * more and the foundry 12; Mainspring, a fifth endless track fed by heavy launches, 2 a level. Each says
 * what it gives in numbers, and a yard that has not raised Mainspring keeps exactly the text it kept.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { learn } from "./goals.ts";
import { bareLand } from "./land.ts";
import { give } from "./yards.ts";

const land = bareLand(34, 20, [], [26, 10]);
const goal = (id: string): F.Goal => F.goal(id);
/** A yard with every goal up to `done` done, and the goals named. */
function yard(tier: number, ...ids: string[]): F.Yard {
  const y = F.create({ land, tier, seed: 1 });
  for (const id of ids) learn(y, goal(id));
  return y;
}
/** Sets the piece on a tile's clock by the command; says why not, or "done". */
function clocked(y: F.Yard, i: number, n: number, d: number): string {
  const did = give(y, { do: "clock", tiles: [i], n, d });
  return "refused" in did ? did.why : "done";
}
const says = (id: string): string[] =>
  F.unlockedBy(goal(id), land).map((u) => `${u.name}${"amount" in u && u.amount ? ` ${u.amount}` : ""}: ${u.says}`);

describe("the clock's unlocks", () => {
  test("the drawing board lets a clock go below 100%, not above", () => {
    const y = F.create({ land, tier: 3, seed: 1 });
    expect([y.open.underclock, y.open.overclock, y.open.slots]).toEqual([true, false, 0]);
    expect(F.build(y, F.BENCH, 20, 10, 0, Infinity).ok).toBe(true);
    const i = F.at(y, 20, 10);
    expect(clocked(y, i, 1, 2)).toBe("done");
    expect(clocked(y, i, 3, 2)).toBe("Clocks above 100% are not unlocked yet");
    expect(says("drawing")).toContain(
      "Clock 1% to 100%: A machine, gatherer or burner can run slower, set on its card. At half its pace it draws 40% of the power.",
    );
  });

  test("Overclocking is tier 7's research, priced at the median of the rest of tier 7's, in Star folios, and last in the list", () => {
    const research = F.RESEARCH.at(-1);
    expect(research?.id).toBe("overclocking");
    const rest = F.RESEARCH.filter((r) => r.tier === 7 && r.id !== "overclocking")
      .map((r) => Object.values(r.cost).reduce((n, c) => n + (c ?? 0), 0))
      .toSorted((a, b) => a - b);
    expect([research?.tier, research?.cost.star, rest[Math.floor(rest.length / 2)]]).toEqual([7, 25_000, 25_000]);
    expect(says("overclocking")).toEqual([
      "Clock up to 250%: A machine, gatherer or burner can run faster, set on its card. At twice its pace it draws 2.5 times the power.",
      "Overclock slots 6 more: Each of your yards has 6 more overclock slots. A clock past 100% uses one for each 50 points begun.",
    ]);
  });

  test("Three more lights and the foundry give 6 and 12 slots, which wait for Overclocking; all three, 24", () => {
    expect(says("threelights")).toEqual([
      "Overclock slots 6 more: Each of your yards has 6 more overclock slots. A clock past 100% uses one for each 50 points begun.",
    ]);
    expect(F.unlockedBy(goal("foundry"), land).map((u) => ("amount" in u ? u.amount : ""))).toEqual(["12 more"]);
    const open = F.openOf([goal("threelights"), goal("foundry")]);
    expect([open.slots, open.overclock]).toEqual([18, false]);
    expect(F.openOf([goal("threelights"), goal("foundry"), goal("overclocking")]).slots).toBe(24);
  });

  test("Mainspring, fed by heavy launches, raises every yard's slots by 2 a level, with no top", () => {
    const t = F.TRACKS.find((k) => k.id === "mainspring");
    expect(t && [t.name, t.fed, t.raises, t.step, t.top]).toEqual(["Mainspring", "heavy", "slots", { each: 2 }, null]);
    expect(F.raisedBy(F.openOf([goal("overclocking")]), [0, 0, 0, 0, 3]).slots).toBe(12);
  });

  test("a yard that has not raised Mainspring keeps the text it kept; one that has keeps its level by name", () => {
    const y = yard(11);
    const heavy = F.LAUNCH_KINDS.indexOf("heavy");
    const mainspring = F.TRACK_IDS.indexOf("mainspring");
    y.launches.ever[heavy] = 3;
    const before = F.encode(y);
    expect(JSON.parse(before).launches.levels).toBeUndefined();
    y.launches.levels[mainspring] = 2;
    y.launches.spent[heavy] = 3;
    const raised = JSON.parse(F.encode(y));
    expect(raised.launches.levels).toEqual({ mainspring: 2 });
    expect(raised.v).toBe(JSON.parse(before).v);
  });
});

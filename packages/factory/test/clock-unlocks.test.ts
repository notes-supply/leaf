/**
 * The clock's unlocks: the drawing board lets a piece's clock go below 100%; Overclocking, tier 7's
 * newest research, lets it go above and gives every yard 12 overclock slots; Three more lights gives 12
 * more and the foundry 24; Mainspring, a fifth endless track fed by heavy launches, 4 a level. Each says
 * what it gives in numbers, and a yard that has not raised Mainspring keeps exactly the text it kept.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { factoryResearch, learn } from "./goals.ts";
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
    expect(clocked(y, i, 3, 2)).toContain("Overclocking");
    expect(says("drawing")).toContain(
      "Clock 1% to 100%: A machine, gatherer or burner can run slower, set on its card. At half its pace it draws 40% of the power.",
    );
  });

  test("Overclocking is tier 7's research, priced at the median of the rest of tier 7's, in Star folios, and last in the list but the reactor's", () => {
    const research = factoryResearch.at(-2);
    expect(factoryResearch.at(-1)?.id).toBe("reactor");
    expect(research?.id).toBe("overclocking");
    const rest = factoryResearch
      .filter((r) => r.tier === 7 && r.id !== "overclocking")
      .map((r) => Object.values(r.cost).reduce((n, c) => n + (c ?? 0), 0))
      .toSorted((a, b) => a - b);
    expect([research?.tier, research?.cost.star, rest[Math.floor(rest.length / 2)]]).toEqual([7, 25_000, 25_000]);
    expect(says("overclocking")).toEqual([
      "Clock up to 250%: A machine, gatherer or burner can run faster, set on its card. At twice its pace it draws 2.5 times the power.",
      "Overclock slots 12 more: Each of your yards has 12 more overclock slots. A clock past 100% uses one for each 50 points begun.",
    ]);
  });

  test("the rocket and foundry projects add 12 and 24 slots once Overclocking opens, for 48 in all", () => {
    expect(says("threelights")).toEqual([
      "Overclock slots 12 more: Each of your yards has 12 more overclock slots. A clock past 100% uses one for each 50 points begun.",
    ]);
    expect(F.unlockedBy(goal("foundry"), land).map((u) => ("amount" in u ? u.amount : ""))).toEqual(["24 more"]);
    const open = F.openOf([goal("threelights"), goal("foundry")]);
    expect([open.slots, open.overclock]).toEqual([36, false]);
    expect(F.openOf([goal("threelights"), goal("foundry"), goal("overclocking")]).slots).toBe(48);
  });

  test("the Overclock slots track buys four more slots per level with heavy launches and has no cap", () => {
    const t = F.TRACKS.find((k) => k.id === "mainspring");
    expect(t && [t.name, t.fed, t.raises, t.step, t.top]).toEqual([
      "Overclock slots",
      "heavy",
      "slots",
      { each: 4 },
      null,
    ]);
    expect(F.raisedBy(F.openOf([goal("overclocking")]), [0, 0, 0, 0, 3]).slots).toBe(24);
  });

  test("a yard that has not raised Overclock slots keeps the text it kept; one that has keeps its level by name", () => {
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

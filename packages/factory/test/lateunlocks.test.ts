/**
 * Tier 8 and 9's works each unlock one step further of a number tiers 5 to 7 raise (12-12): the
 * reward a work shows on its card before it is taken. What is open is worked out from the goals
 * done (`openOf`), so a yard that finished one before then has its step as it is next read.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import * as F from "../src/index.ts";

/** Each work, the number it raises, and to what. */
const STEPS: readonly (readonly [string, F.Numbered | "blueprints", number])[] = [
  ["warmhats", "stops", 7],
  ["testfiring", "reach", 180],
  ["launch", "crate", 3072],
  ["moonlumps", "blueprints", 16],
  ["skyroad", "away", 54],
  ["steelfolios", "stops", 8],
  ["bridge", "stops", 9],
  ["townpower", "depot", 1000],
  ["tower", "away", 60],
];

/** The step a goal's unlock gives of a number. */
function stepOf(g: F.Goal, of: F.Numbered | "blueprints"): number | undefined {
  const u = F.GOALS[g]?.unlocks;
  return of === "blueprints" ? u?.blueprints?.count : u?.[of];
}

describe("tier 8 and 9's works unlock a step further", () => {
  test("every node of tiers 8 and 9 unlocks something but the two whose step was the ground's, each of these the step named", () => {
    const empty = F.ALL_GOALS.filter((g) => {
      const info = F.GOALS[g];
      return info && F.isNode(g) && (info.tier === 8 || info.tier === 9) && F.unlockedBy(g, F.LAND).length === 0;
    });
    // Their step made each plot's ground clear more smog, which went on 2026-12-12.
    expect(empty.map((g) => F.GOALS[g]?.id)).toEqual(["threelights", "foundry"]);
    expect(STEPS.map(([id, of]) => [id, stepOf(F.goal(id), of)])).toEqual(STEPS.map(([id, , to]) => [id, to]));
  });

  test("each is past what tiers 5 to 7 give, and its card says so", () => {
    const before = F.ALL_GOALS.filter((g) => (F.GOALS[g]?.tier ?? 0) <= 7);
    for (const [id, of, to] of STEPS) {
      const most = Math.max(0, ...before.map((g) => stepOf(g, of) ?? 0));
      const [said] = F.unlockedBy(F.goal(id), F.LAND);
      expect([id, to > most, (said?.says ?? "").length > 0]).toEqual([id, true, true]);
    }
    expect(F.unlockedBy(F.goal("skyroad"), F.LAND)[0]?.says).toBe(
      "The yard runs for 54 hours after you leave, up from 48.",
    );
    expect(F.unlockedBy(F.goal("townpower"), F.LAND)[0]?.says).toBe("The depot makes 1,000 power, up from 750.");
  });

  test("a yard kept before them, past its launches, has each step of the works it finished as it is read", () => {
    // Kept by the Leaf before tier 9's groundwork: 21 rockets launched, tier 8's works done but The sky road.
    const kept: { text: string } = JSON.parse(readFileSync(`${import.meta.dir}/before-tier9.json`, "utf8"));
    const y = F.decode(kept.text);
    if (!y) throw new Error("the kept yard does not read");
    const done = (id: string): boolean => y.done.includes(F.goal(id));
    expect([
      y.launches.ever[0],
      ["warmhats", "testfiring", "launch", "moonlumps", "threelights"].every(done),
      done("skyroad"),
    ]).toEqual([21, true, false]);
    const o = y.open;
    expect([o.stops, o.reach, o.crate, o.blueprints, o.away / 36_000]).toEqual([7, 180, 3072, 16, 48]);
    // Read back again, it is the same yard.
    const again = F.decode(F.encode(y), y.land);
    expect(again && F.check(again)).toBe(F.check(y));
  });

  test("the longest time away a goal gives is the tower's 60 hours, and Nights takes it half as long again", () => {
    const nights = F.TRACKS.find((t) => t.id === "nights");
    const own = F.openOf(F.ALL_GOALS.filter((g) => F.isNode(g))).away / 36_000;
    expect([own, nights?.top]).toEqual([60, 10]);
  });
});

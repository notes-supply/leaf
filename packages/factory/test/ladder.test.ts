/**
 * Line grades open in order (`LINE_LADDER`): each grade's goal needs the one below it, no grade comes
 * with a higher one, and a yard kept before they were chained, with a higher one done and not the new
 * ones below it, has those count as done (`openOf`): offered nothing that gives nothing, never slower
 * than before, and given back what it had given toward them.
 */
import { describe, expect, test } from "bun:test";

import { LINE_LADDER } from "../src/content/lines.ts";
import * as F from "../src/index.ts";
import { give } from "./yards.ts";

const BELT = F.kind("belt");
const LADDER = LINE_LADDER.map((id) => F.goal(id));
/** Every goal but the line grades', at tier 9: what a long-played yard has done. */
const OTHERS = F.ALL_GOALS.filter((g) => !LADDER.includes(g));

/** A yard with every other goal done and these line goals. */
function yardWith(ids: readonly string[]): F.Yard {
  const y = F.create({ seed: 3 });
  y.done = [...OTHERS, ...ids.map((id) => F.goal(id))];
  F.reopen(y);
  return y;
}
/** The line goals Research and the projects offer now. */
const offered = (y: F.Yard): string[] => LINE_LADDER.filter((id) => F.ready(y.open, F.goal(id)));
/** The belt grades the yard may build. */
const builds = (y: F.Yard): number[] =>
  [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((g) => F.locked(y.open, { build: BELT, grade: g }) === null);
/** The yard written and read back, as Leaf keeps it. */
function kept(y: F.Yard, v?: number): F.Yard {
  const raw = JSON.parse(F.encode(y));
  const back = F.decode(JSON.stringify(v === undefined ? raw : { ...raw, v }));
  if (!back) throw new Error("the kept yard does not read");
  return back;
}

describe("line grades in order", () => {
  test("a goal counted as done by a higher one gives everything it unlocks, not its line grade alone", () => {
    // Wound lines done without Brass fittings, as a yard could before the grades were chained.
    const y = F.create({ seed: 3 });
    const without = new Set(
      ["brassfittings", "lines4", "launchlines", "tarlines", "gatherer4"].map((id) => F.goal(id)),
    );
    y.done = F.ALL_GOALS.filter((g) => !without.has(g));
    F.reopen(y);
    // Brass fittings also opens grade 3 gatherers.
    expect(F.locked(y.open, { build: F.GATHERER, grade: 3 })).toBeNull();
  });

  test("each line grade's goal needs the one below it", () => {
    const below = LINE_LADDER.slice(1).map((id, k) => [
      id,
      F.GOALS[F.goal(id)]?.needs.includes(F.goal(LINE_LADDER[k] ?? "")),
    ]);
    expect(below).toEqual(LINE_LADDER.slice(1).map((id) => [id, true]));
  });

  test("played in order, each goal offers the next grade alone, and no grade comes with a higher one", () => {
    const y = yardWith([]);
    expect([offered(y), builds(y)]).toEqual([["rollers"], [1]]);
    for (const [k, g] of LADDER.entries()) {
      y.done.push(g);
      F.reopen(y);
      const grades = Array.from({ length: k + 2 }, (_, i) => i + 1);
      expect([LINE_LADDER[k], builds(y), offered(y)]).toEqual([
        LINE_LADDER[k],
        grades,
        LINE_LADDER.slice(k + 1, k + 2),
      ]);
    }
  });

  test("the rules refuse a belt above the grades unlocked, whatever the page sends", () => {
    const y = yardWith(["rollers", "wax", "gearedlines"]);
    const [x, z] = [y.land.depot[0] - 3, y.land.depot[1] - 3];
    const did = give(y, { do: "build", kind: "belt", x, y: z, dir: 0, grade: 5 });
    expect(did).toMatchObject({ why: expect.stringContaining("Brass rollers for the lines") });
    expect(y.kind[F.at(y, x, z)]).toBe(F.NONE);
  });
});

describe("a yard kept before the line goals were chained", () => {
  // What each mix of the old unlocks (wax: old grade 2, Brass fittings: 3, Star-iron lines: 4)
  // could build before #336, at its fastest, which it must still reach.
  const OLD: readonly { ids: string[]; perMinute: number }[] = [
    { ids: [], perMinute: 150 },
    { ids: ["wax"], perMinute: 225 },
    { ids: ["wax", "brassfittings"], perMinute: 300 },
    { ids: ["wax", "brassfittings", "lines4"], perMinute: 600 },
  ];
  for (const { ids, perMinute } of OLD)
    test(`with ${ids.join(" + ") || "none"} done: the goals below count as done, the next is offered, nothing slower`, () => {
      const y = kept(yardWith(ids));
      const top = Math.max(-1, ...ids.map((id) => LINE_LADDER.indexOf(id)));
      // What it did stays as kept; every line goal up to the highest counts as done, and only the next is offered.
      expect(y.done.filter((g) => LADDER.includes(g)).map((g) => F.GOALS[g]?.id)).toEqual(ids);
      expect(LINE_LADDER.filter((id) => y.open.done[F.goal(id)] === 1)).toEqual(LINE_LADDER.slice(0, top + 1));
      expect(offered(y)).toEqual(LINE_LADDER.slice(top + 1, top + 2));
      expect(builds(y)).toEqual(Array.from({ length: top + 2 }, (_, i) => i + 1));
      expect(F.carried(F.highest(y.open, BELT))).toBeGreaterThanOrEqual(perMinute);
    });

  test("what was given toward a goal that now counts as done goes back to the depot, and it leaves the line", () => {
    const y = yardWith([]);
    // As #336 left it: Planed boards in hand with planks given, then wax done some other way.
    F.hold(y, F.goal("rollers"));
    y.got[F.goal("rollers")] = F.countsOf({ plank: 40 });
    y.done.push(F.goal("wax"));
    F.reopen(y);
    const planks = y.depot[F.item("plank")] ?? 0;
    const back = kept(y);
    expect([back.hand === F.goal("rollers"), back.got[F.goal("rollers")] ?? null]).toEqual([false, null]);
    expect(back.depot[F.item("plank")]).toBe(planks + 40);
    // Given back once: kept again, it is not given back again.
    expect(kept(back).depot[F.item("plank")]).toBe(planks + 40);
  });

  test("an old grade 4 belt (Star look, 600 a minute) reads as grade 8; grades 2 and 3 keep their pace", () => {
    const y = yardWith(["wax", "brassfittings", "lines4"]);
    const [x, z] = [y.land.depot[0] - 3, y.land.depot[1] - 3];
    F.build(y, BELT, x, z, 0, Infinity, { grade: 3 });
    const i = F.at(y, x, z);
    y.grade[i] = 4;
    const back = kept(y, F.FOURTH);
    expect([back.grade[i], F.carried(back.grade[i] ?? 0)]).toEqual([8, 1800]);
    expect([F.carried(2), F.carried(3)]).toEqual([225, 300]);
  });
});

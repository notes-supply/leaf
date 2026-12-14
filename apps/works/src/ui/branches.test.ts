import { expect, test } from "bun:test";

import { ALL_GOALS, type Goal, goal, GOALS, isNode, TIERS } from "@sequoia-leaf/factory";

import { branches, routeTo } from "./branches.ts";

const studies = ALL_GOALS.filter((g) => !isNode(g));

test("each study has one place on its tier, every path goes forward and misses the other studies", () => {
  for (const tier of TIERS.keys()) {
    const tree = branches(tier, studies);
    const here = tree.map((b) => b.goal);
    expect(new Set(here).size).toBe(here.length);
    for (const g of studies) if (GOALS[g]?.tier === tier) expect(here).toContain(g);
    for (const b of tree) {
      expect(GOALS[b.goal]?.tier).toBeLessThanOrEqual(tier);
      for (const other of tree) {
        if (b.goal !== other.goal && b.column === other.column)
          expect(Math.abs(b.row - other.row)).toBeGreaterThanOrEqual(1);
      }
      for (const parent of b.parents) expect(tree.find((p) => p.goal === parent)?.column).toBe(b.column - 1);
      const path = routeTo(tree, b.goal);
      if (GOALS[b.goal]?.tier === tier) for (const p of GOALS[b.goal]?.needs ?? []) expect(path.has(p)).toBe(true);
    }
  }
});

test("the way to the orrery takes both branches and the observatory project, stopping at earlier tiers", () => {
  const tree = branches(4, studies);
  const way = routeTo(tree, goal("orreryplans"));
  const expected = ["orreryplans", "lenses", "pipework", "clockmaking", "tooling3", "tooling", "observatory"];
  expect(way).toEqual(new Set(expected.map((name) => goal(name))));
});

test("unlisted research is absent even when reached from a later branch", () => {
  const hidden = new Set<Goal>([goal("longreach"), goal("longerreach")]);
  const shown = studies.filter((g) => !hidden.has(g));
  for (const t of [3, 5]) {
    const tree = branches(t, shown);
    expect(tree.some((b) => hidden.has(b.goal))).toBe(false);
  }
});

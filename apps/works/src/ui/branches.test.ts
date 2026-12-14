import { expect, test } from "bun:test";

import { ALL_GOALS, type Goal, goal, GOALS, isNode, TIERS } from "@sequoia-leaf/factory";

import { roadTo, routeTo } from "./branches.ts";

const studies = ALL_GOALS.filter((g) => !isNode(g));

test("the road reaches the launch through the four lessons and each commission, leaving side branches optional", () => {
  const stages = roadTo(8, studies);
  const tree = stages.flatMap((s) => s.steps);
  const way = routeTo(tree, goal("launchpad"));
  for (const g of ALL_GOALS) {
    const info = GOALS[g];
    if (!info) continue;
    if (info.tier < 8 && (info.kind === "commission" || info.kind === "lesson")) expect(way.has(g)).toBe(true);
    if (info.tier > 8) expect(tree.some((s) => s.goal === g)).toBe(false);
  }
  for (const needed of ["charging", "cells", "hulls", "rocketfuel", "cracker"])
    expect(way.has(goal(needed))).toBe(true);
  for (const side of ["clerk", "orreryplans", "launch", "testfiring"]) expect(way.has(goal(side))).toBe(false);
});

test("each study has one place. Every prerequisite is on its path and comes before it", () => {
  const stages = roadTo(TIERS.length - 1, studies);
  const tree = stages.flatMap((s) => s.steps);
  const all = tree.map((s) => s.goal);
  expect(new Set(all).size).toBe(all.length);
  for (const g of studies) expect(all).toContain(g);
  for (const stage of stages)
    for (const step of stage.steps) {
      for (const other of stage.steps) {
        if (step.goal !== other.goal && step.column === other.column)
          expect(Math.abs(step.row - other.row)).toBeGreaterThanOrEqual(1);
      }
      const route = routeTo(tree, step.goal);
      for (const p of GOALS[step.goal]?.needs ?? []) expect(route.has(p)).toBe(true);
      for (const p of step.parents) {
        expect(all).toContain(p);
        expect(all.indexOf(p)).toBeLessThan(all.indexOf(step.goal));
      }
    }
});

test("the way to the orrery takes both branches and the observatory project", () => {
  const way = routeTo(
    roadTo(4, studies).flatMap((s) => s.steps),
    goal("orreryplans"),
  );
  for (const id of ["orreryplans", "lenses", "pipework", "clockmaking", "tooling3", "tooling", "observatory"])
    expect(way.has(goal(id))).toBe(true);
});

test("unlisted research is absent even when reached from a later branch", () => {
  const hidden = new Set<Goal>([goal("longreach"), goal("longerreach")]);
  const shown = studies.filter((g) => !hidden.has(g));
  const tree = roadTo(TIERS.length - 1, shown).flatMap((s) => s.steps);
  expect(tree.some((b) => hidden.has(b.goal) || b.parents.some((p) => hidden.has(p)))).toBe(false);
});

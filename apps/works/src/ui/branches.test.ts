import { expect, test } from "bun:test";

import { ALL_GOALS, type Goal, goal, GOALS, isNode, TIERS } from "@sequoia-leaf/factory";

import { branches, roadTo, routeTo } from "./branches.ts";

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

test("every stop on the whole road can be inspected with its parents in a tier", () => {
  const listed = studies.filter((g) => g !== goal("longreach") && g !== goal("longerreach"));
  const stages = roadTo(TIERS.length - 1, listed);
  const all = stages.flatMap((s) => s.steps).map((s) => s.goal);
  expect(new Set(all).size).toBe(all.length);
  expect(all).not.toContain(goal("longreach"));
  for (const stage of stages) {
    const local = branches(stage.tier, listed);
    for (const step of stage.steps) {
      expect(local.some((s) => s.goal === step.goal)).toBe(true);
      for (const p of step.parents) expect(all).toContain(p);
    }
  }
});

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

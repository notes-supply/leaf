import { expect, test } from "bun:test";

import {
  ALL_GOALS,
  create,
  forAt,
  goal,
  GOALS,
  isNode,
  item,
  ITEM_INFO,
  kind,
  KIND_INFO,
  LAND,
  unlockedBy,
} from "@sequoia-leaf/factory";
import type { Row } from "@sequoia-leaf/kit/card.ts";

import { researchListed } from "../figure/reach.ts";
import { machineRef, nodeRef, plotRef, recipeRef, tierRef, unlockRef } from "./refs.ts";
import { goalRows, itemRows, openedBy, studyPurpose, tierRows } from "./relations.ts";

const refs = (rows: readonly Row[]): string[] => rows.flatMap((row) => row.things.map((t) => t.ref));

test("each unlock leads back to its goal, even the other plots in a parcel", () => {
  const { open } = create({ tier: 10, seed: 3 });
  for (const g of ALL_GOALS) {
    if (!isNode(g) && !researchListed(g)) continue;
    for (const u of unlockedBy(g, LAND)) {
      const entries = u.is === "land" ? u.plots.map(plotRef) : [unlockRef(u)];
      for (const ref of entries) expect(refs(openedBy(LAND, open, ref))).toContain(nodeRef(g));
    }
  }
  expect(refs(openedBy(LAND, open, machineRef(kind("assembler"), 2)))).toEqual([nodeRef(goal("assembler"))]);
});

test("the way from an ingredient to a study includes the machine that makes it", () => {
  const { open } = create({ tier: 3, seed: 3 });
  const brass = item("brass");
  expect(refs(itemRows(LAND, open, item("gear")))).toContain(recipeRef(brass));
  expect(refs(itemRows(LAND, open, brass))).toEqual(
    expect.arrayContaining([nodeRef(goal("brassfolio")), nodeRef(goal("workshop"))]),
  );
  expect(refs(goalRows(open, goal("oilpress")))).toContain(nodeRef(goal("brassfolio")));
  expect(refs(itemRows(LAND, open, item("glass")))).not.toContain(recipeRef(item("bulb")));
  const later = create({ tier: 5, seed: 3 }).open;
  expect(refs(itemRows(LAND, later, item("glass")))).toContain(recipeRef(item("bulb")));
});

test("the closest zoom describes a current recipe or the machine that takes its output", () => {
  const { open } = create({ tier: 3, seed: 3 });
  const oil = goal("oilpress");
  const use = studyPurpose(LAND, open, oil, unlockedBy(oil, LAND));
  const lantern = ITEM_INFO[item("lantern")];
  const pipe = ITEM_INFO[item("pipe")];
  const charger = KIND_INFO[kind("charger")];
  if (!lantern || !pipe || !charger) throw Error("Missing goods or charger");
  expect(use).toContain(lantern.many);
  expect(use).not.toContain(pipe.many);
  expect(forAt(item("oil"), open.tier).startsWith(use)).toBe(true);
  const cells = goal("cells");
  const later = create({ tier: 8, seed: 3 }).open;
  expect(studyPurpose(LAND, later, cells, unlockedBy(cells, LAND)).toLowerCase()).toContain(charger.name.toLowerCase());
});

test("the next tier points to its commission but keeps what lies beyond it hidden", () => {
  const { open } = create({ tier: 3, seed: 3 });
  expect(refs(tierRows(LAND, open, 4))).toEqual([nodeRef(goal("lanterns"))]);
  expect(refs(openedBy(LAND, open, recipeRef(item("bulb"))))).toEqual([tierRef(5)]);
  const here = refs(tierRows(LAND, open, 3));
  for (const g of ALL_GOALS) {
    if (GOALS[g]?.tier !== 3 || isNode(g)) continue;
    expect(here.includes(nodeRef(g))).toBe(researchListed(g));
  }
});

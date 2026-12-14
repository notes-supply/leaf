import { expect, test } from "bun:test";

import { ALL_GOALS, create, goal, GOALS, isNode, item, kind, LAND, unlockedBy } from "@sequoia-leaf/factory";
import type { Row } from "@sequoia-leaf/kit/card.ts";

import { researchListed } from "../figure/reach.ts";
import { machineRef, nodeRef, plotRef, recipeRef, tierRef, unlockRef } from "./refs.ts";
import { goalRows, itemRows, openedBy, tierRows } from "./relations.ts";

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

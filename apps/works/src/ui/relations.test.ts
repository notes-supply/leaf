import { expect, test } from "bun:test";

import {
  ALL_GOALS,
  ALL_KINDS,
  BELT,
  CARTDOCK,
  create,
  forAt,
  goal,
  GOALS,
  isNode,
  item,
  ITEM_INFO,
  type Kind,
  kind,
  KIND_INFO,
  LAND,
  unlockedBy,
} from "@sequoia-leaf/factory";
import type { Row } from "@sequoia-leaf/kit/card.ts";
import { namedIn } from "@sequoia-leaf/kit/face.ts";

import { researchListed } from "../figure/reach.ts";
import { itemRef, machineRef, nodeRef, plotRef, recipeRef, tierRef, unlockRef } from "./refs.ts";
import { goalRows, itemRows, makingAt, openedBy, piecePurpose, studyPurpose, tierRows } from "./relations.ts";

const refs = (rows: readonly Row[]): string[] => rows.flatMap((row) => row.things.map((t) => t.ref));

function links({ what, mentions }: ReturnType<typeof makingAt>) {
  return namedIn(what, mentions).parts.flatMap((part) => (typeof part === "string" ? [] : [part.ref]));
}

const purposeLinks = (k: Kind) => links(piecePurpose(k));

test("the recipe links both furnace products and an air works with no material input", () => {
  expect(links(makingAt(kind("airworks"), item("oxygen")))).toContain(itemRef(item("oxygen")));
  expect(links(makingAt(kind("furnace"), item("steel")))).toEqual(
    (["ingot", "coal", "oxygen", "steel", "slag"] as const).map((n) => itemRef(item(n))),
  );
});

test("a piece leads to the goods and pieces its own purpose names, without a yard or a running machine", () => {
  for (const k of ALL_KINDS) {
    expect(piecePurpose(k).what).toBeTruthy();
    expect(purposeLinks(k)).not.toContain(machineRef(k));
  }
  expect(purposeLinks(CARTDOCK)).toContain(machineRef(BELT));
  expect(purposeLinks(kind("smelter"))).toEqual([
    itemRef(item("salvage")),
    itemRef(item("copper")),
    itemRef(item("ingot")),
    itemRef(item("slag")),
  ]);
});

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

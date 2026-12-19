import { expect, test } from "bun:test";

import {
  ALL_GOALS,
  ALL_ITEMS,
  ALL_KINDS,
  at,
  BELT,
  build,
  CARTDOCK,
  CHARGED,
  create,
  DEPOT,
  forAt,
  goal,
  GOALS,
  isNode,
  type Item,
  item,
  ITEM_INFO,
  type Kind,
  kind,
  KIND_INFO,
  LAND,
  litAt,
  NODES,
  RECIPE,
  ROCKETS_N,
  setRecipe,
  STUDY,
  TIERS,
  unlockedBy,
  UNPACKER,
} from "@sequoia-leaf/factory";
import { gearName } from "@sequoia-leaf/factory/field.ts";
import { bareLand } from "@sequoia-leaf/factory/test/land.ts";
import { fill } from "@sequoia-leaf/factory/test/launch.ts";
import type { Row } from "@sequoia-leaf/kit/card.ts";
import { namedIn } from "@sequoia-leaf/kit/face.ts";

import { researchListed } from "../figure/reach.ts";
import { itemRef, machineRef, nodeRef, plotRef, recipeRef, tierRef, unlockRef } from "./refs.ts";
import {
  commissionPurpose,
  goalRows,
  itemPurpose,
  itemRows,
  makerTile,
  makingAt,
  openedBy,
  piecePurpose,
  studyPurpose,
  tierRows,
} from "./relations.ts";

test("a drawing points to the machine set up for it before a free one, leaving both as they were", () => {
  const w = create({ land: bareLand(32, 22, [], [28, 18]), tier: 5, seed: 3 });
  const product = item("tool");
  const r = RECIPE[product];
  if (!r) throw Error("No tool recipe");
  expect(makerTile(w, product)).toBe(-1);
  for (const x of [8, 10]) expect(build(w, r.by, x, 9, 0, Infinity).ok).toBe(true);
  expect(makerTile(w, product)).toBe(at(w, 8, 9));
  expect(setRecipe(w, 10, 9, product)).toBeNull();
  expect(makerTile(w, product)).toBe(at(w, 10, 9));
  expect(w.set[at(w, 10, 9)]).toBe(product);
  expect(makerTile(w, item("ingot"))).toBe(-1);
});

test("the drawing points at the powered workshop with parts and a way out", () => {
  const w = create({ land: bareLand(32, 22, [], [17, 12]), tier: 8, seed: 3 });
  const product = item(gearName("buggy"));
  const recipe = RECIPE[product];
  if (!recipe) throw Error("No design");
  for (const [x, y] of [
    [2, 2],
    [13, 11],
    [13, 12],
    [13, 13],
  ] as const) {
    expect(build(w, recipe.by, x, y, 0, Infinity).ok).toBe(true);
    if (y === 11) continue;
    expect(build(w, BELT, x + 1, y, 0, Infinity).ok).toBe(true);
  }
  const empty = at(w, 13, 12),
    ready = at(w, 13, 13);
  expect(litAt(w, at(w, 2, 2))).toBe(false);
  expect(litAt(w, empty)).toBe(true);
  expect(makerTile(w, product)).toBe(empty);
  const component = recipe.from[1];
  if (component === undefined) throw Error("Missing part");
  fill(w, ready, component, 1);
  expect(makerTile(w, product)).toBe(ready);
  fill(w, empty, item("plank"), 1);
  expect(makerTile(w, product)).toBe(ready);
});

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

test("every good has a next use, and refused goods never send someone to sell them at the depot", () => {
  for (let tier = 0; tier < TIERS.length; tier++) {
    const { open } = create({ tier, seed: 3 });
    for (const n of ALL_ITEMS) {
      const purpose = itemPurpose(LAND, open, n);
      expect(purpose.what.length).toBeGreaterThan(0);
      const refs = links(purpose);
      expect(refs.length).toBeGreaterThan(0);
      if (ITEM_INFO[n]?.unsold) expect(refs).not.toContain(machineRef(DEPOT));
    }
  }
});

test("products link from use to use without revealing a later recipe", () => {
  const { open } = create({ tier: 3, seed: 3 });
  const forGood = (n: Item) => links(itemPurpose(LAND, open, n));
  expect(forGood(item("gear"))).toContain(itemRef(item("engine")));
  expect(forGood(item("glass"))).not.toContain(itemRef(item("bulb")));
  expect(forGood(item("brass"))).toContain(machineRef(STUDY));
  // A town can already be buying a later good. Its card leads with the offer
  // until there is a use the member can see, without giving away the launch.
  expect(itemPurpose(LAND, open, item("hull")).sale).toBe(true);
  expect(forGood(item("hull"))).not.toContain(machineRef(kind("launchpad")));
  const later = create({ tier: 10, seed: 3 });
  const use = (n: Item) => links(itemPurpose(later.land, later.open, n));
  expect(use(item("hull"))).toContain(machineRef(kind("launchpad")));
  expect(use(item("pitch"))).toContain(machineRef(kind("powerhouse")));
  expect(use(item("slag"))).toContain(itemRef(item("gravel")));
  expect(use(item("feed"))).toContain(machineRef(kind("grower")));
  expect(use(item("deadfall20"))).toEqual([machineRef(UNPACKER), itemRef(item("deadfall"))]);
  expect(use(item("cell"))).toContain(machineRef(CHARGED.by));
  expect(use(CHARGED.gives)).toContain(machineRef(kind("launchpad")));
  expect(use(item("rocket"))).toContain(machineRef(DEPOT));
  expect(use(item("spent"))).toEqual([machineRef(DEPOT)]);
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

test("equipment studies describe the design instead of offering a sale", () => {
  const { open } = create({ tier: 10, seed: 3 });
  for (const g of ALL_GOALS) {
    const rewards = unlockedBy(g, LAND);
    const first = rewards[0];
    if (first?.is !== "recipe") continue;
    const product = ITEM_INFO[first.item]?.equipment;
    if (product) {
      expect(studyPurpose(LAND, open, g, rewards)).toBe(product.detail);
      expect(itemPurpose(LAND, open, first.item).sale).toBeUndefined();
    }
  }
});

test("commissions link both tiers and the place that actually counts a delivery", () => {
  for (const g of ALL_GOALS) {
    const info = GOALS[g];
    if (info?.kind !== "commission") {
      expect(commissionPurpose(g, false)).toBeNull();
      continue;
    }
    const { open } = create({ tier: info.tier, seed: 3 });
    const rocket = ROCKETS_N.find((r) => info.want[r.counts]);
    for (const inHand of [false, true]) {
      const ask = commissionPurpose(g, inHand);
      if (!ask) throw Error(info.title);
      expect(ask.what).toBe(studyPurpose(LAND, open, g, unlockedBy(g, LAND)));
      const words = (what: string) => links({ ...ask, what });
      expect(words(ask.from)).toEqual([tierRef(info.tier)]);
      expect(words(ask.what)).toEqual([tierRef(info.tier + 1)]);
      expect(words(ask.next)).toEqual(
        rocket ? [itemRef(rocket.counts), machineRef(kind("launchpad"))] : [machineRef(DEPOT)],
      );
      // The speaker's "still on a shelf" must never open the Still.
      expect(words(NODES[g]?.say ?? "")).not.toContain(machineRef(kind("still")));
    }
  }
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

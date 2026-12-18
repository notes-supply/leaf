/**
 * Whatever a screen shows as a thing has a picture. This walks the rules' tables: every item, every
 * kind of piece, every tool, every number a goal may raise, and so every thing any goal unlocks; and
 * every goal (a lesson, a project, a commission, a piece of research) has a thing whose picture
 * stands for it. A thing added to the tables without one fails here, by its name.
 *
 * Nothing is drawn (there is no canvas here): each picture is looked up in the table it is drawn
 * from, which is what the page itself does.
 */
import { describe, expect, test } from "bun:test";

import {
  ALL_GOALS,
  ALL_ITEMS,
  ALL_KINDS,
  GOALS,
  isNode,
  itemName,
  kindName,
  LAND,
  ROCKETS_N,
  START,
  TOOLS,
  type Unlock,
  unlocked,
  unlockedBy,
} from "@sequoia-leaf/factory";

import { DEPOT_PIC } from "../art/index.ts";
import { ROWS } from "../art/items.ts";
import { PAL } from "../art/pal.ts";
import { PAGES } from "../kinds/index.ts";
import { TOOL_ICON } from "./parts.ts";
import { PERK_ART } from "./perks.ts";
import { pictureRef, unlockRef } from "./refs.ts";

/** Whether a thing's rows are a picture: some rows, of one width, with something drawn on them. */
const drawn = (rows: readonly string[] | undefined): boolean =>
  rows !== undefined &&
  rows.length > 0 &&
  rows.every((row) => row.length === rows[0]?.length) &&
  rows.some((row) => /[^.]/.test(row));

/** Whether a thing unlocked has a picture, in the table its kind of thing is drawn from. */
function pictured(u: Unlock): boolean {
  switch (u.is) {
    case "kind":
    case "grade":
      return typeof PAGES[kindName(u.kind)].picture === "function";
    case "recipe":
      return drawn(ROWS[itemName(u.item)]);
    case "tool":
      return typeof TOOL_ICON[u.tool] === "string";
    case "number":
      return typeof PERK_ART[u.of] === "function";
    case "blueprints":
    case "board":
    case "first":
    case "ins":
    case "joining":
    case "felling":
    case "mouths":
    case "autohand":
    case "tracks":
    case "underclock":
    case "overclock":
    case "slots":
      return typeof PERK_ART[u.is] === "function";
    // A rocket is pictured by what a launch of it counts as.
    case "rocket": {
      const counts = ROCKETS_N[u.rocket]?.counts;
      return counts !== undefined && drawn(ROWS[itemName(counts)]);
    }
    // A plot's card has the one picture every plot has, and plots put up for sale together are the cheapest's.
    case "plot":
    case "land":
      return true;
  }
}

describe("a picture for everything a screen shows", () => {
  test("every item in the tables", () => {
    expect(new Set(ALL_ITEMS.map(itemName)).size).toBe(ALL_ITEMS.length);
    for (const k of ALL_ITEMS) expect([itemName(k), drawn(ROWS[itemName(k)])]).toEqual([itemName(k), true]);
  });

  test("every kind of piece, the depot too", () => {
    expect(new Set(ALL_KINDS.map(kindName)).size).toBe(ALL_KINDS.length);
    for (const k of ALL_KINDS)
      expect([kindName(k), typeof PAGES[kindName(k)].picture]).toEqual([kindName(k), "function"]);
  });

  test("the depot's picture for a card is whole in the card's slot: 20 pixels square and its edge, every letter a colour", () => {
    expect(DEPOT_PIC.length).toBe(20);
    for (const row of DEPOT_PIC) {
      expect(row.length).toBe(20);
      for (const letter of row) expect([letter, letter === "." || PAL[letter] !== undefined]).toEqual([letter, true]);
    }
  });

  test("every tool, and every number a goal may raise", () => {
    for (const tool of TOOLS) expect([tool, typeof TOOL_ICON[tool]]).toEqual([tool, "string"]);
    for (const of of [
      "stops",
      "crate",
      "reach",
      "depot",
      "span",
      "away",
      "hooks",
      "blueprints",
      "board",
      "first",
    ] as const)
      expect([of, typeof PERK_ART[of]]).toEqual([of, "function"]);
  });

  test("every thing a new yard has or a goal unlocks, each with a card to open", () => {
    const all = [...unlocked(START, LAND), ...ALL_GOALS.flatMap((g) => unlockedBy(g, LAND))];
    expect(all.length).toBeGreaterThan(30);
    for (const u of all) {
      expect([u.name, pictured(u)]).toEqual([u.name, true]);
      expect(unlockRef(u)).toMatch(/^(?:machine|recipe|plot|tool|perk):/);
    }
  });

  test("every goal: a lesson, a project, a commission and a piece of research each stand for a thing that has one", () => {
    for (const g of ALL_GOALS) {
      const id = GOALS[g]?.id ?? "";
      const ref = pictureRef(g, unlockedBy(g, LAND));
      expect([id, ref !== null]).toEqual([id, true]);
      // Research is known by what it unlocks: a piece of it that unlocked nothing would have only a folio to show.
      if (!isNode(g)) expect([id, unlockedBy(g, LAND).length > 0]).toEqual([id, true]);
    }
  });
});

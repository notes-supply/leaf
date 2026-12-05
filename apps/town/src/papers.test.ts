import { afterEach, describe, expect, test } from "bun:test";

import { RAID_KEYS, RAIDS } from "@sequoia-leaf/core";
import { aPage } from "@sequoia-leaf/kit/standin.ts";

import { questTitle, raidLines } from "./papers.ts";

/** Each line under an element: its words and its classes. */
const lines = (el: HTMLElement): [string | null, string][] =>
  [...el.childNodes].map((n) => [n.textContent, n instanceof HTMLElement ? n.className : ""]);

describe("a quest's title on the board", () => {
  let page: { done: () => void } | null = null;
  afterEach(() => {
    page?.done();
    page = null;
  });

  test("says what the short name of each raid it names stands for, in core's own words", () => {
    expect(raidLines({ raids: ["tcc"] })).toEqual(["TCC is The Canyon Colossus"]);
    expect(raidLines({ raids: ["tna", "nol"] })).toEqual([
      "TNA is The Nameless Anomaly",
      "NOL is Orphion's Nexus of Light",
    ]);
    expect(raidLines({ raids: [] })).toEqual([]);
    for (const raid of RAID_KEYS)
      expect(raidLines({ raids: [raid] })).toEqual([`${raid.toUpperCase()} is ${RAIDS[raid]}`]);
  });

  test("is the title, then a dim line under it for each raid, and nothing more for a quest that names none", () => {
    page = aPage();
    expect(lines(questTitle({ title: "Complete 12 TCC raids or 60 wars", raids: ["tcc"] }))).toEqual([
      ["Complete 12 TCC raids or 60 wars", ""],
      ["TCC is The Canyon Colossus", "k-d"],
    ]);
    expect(lines(questTitle({ title: "Take part in 9 wars", raids: [] }))).toEqual([["Take part in 9 wars", ""]]);
  });
});

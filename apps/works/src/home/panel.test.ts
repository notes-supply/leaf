/**
 * The chooser's panel with no site pressed (`listBody`): how many sites are free for the yard, and,
 * when none is, that it is so and where else homes are taken (`OPEN_TOWNS`), or that nowhere is yet.
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { aPage, Part } from "@sequoia-leaf/kit/standin.ts";

import { STARTING } from "./choosing.ts";
import { justTaken, listBody, otherHomeTowns, type Shown } from "./panel.ts";
import type { Mark } from "./sites.ts";

const page: { done: () => void } = { done: () => {} };
beforeEach(() => {
  page.done = aPage().done;
});
afterEach(() => page.done());

const NONE = { pick: () => {}, take: () => {} };

/** The panel's state for a list told by Leaf, with these marks on the town's sites and these other towns taking homes. */
const shown = (marks: readonly Mark[], others: readonly string[] = []): Shown => ({
  c: { ...STARTING, choices: [] },
  facts: new Map(),
  marks: new Map(marks.map((m, k) => [k, m])),
  suggestions: [],
  friend: { typed: "", found: null },
  preview: null,
  picture: null,
  now: 0,
  owned: 0,
  stays: null,
  others,
});

/** The words of the list's lines. */
const lines = (s: Shown): string[] => listBody(s, NONE).map((p) => (p instanceof Part ? p.textContent : ""));

describe("a site taken from under its card", () => {
  test("is said over the next, by whom once the claims say it", () => {
    expect(justTaken({ name: "Heron Bank" }, { is: "taken", name: "Thistledown" })).toBe(
      "Heron Bank was just taken by Thistledown.",
    );
    expect(justTaken({ name: "Heron Bank" }, { is: "taken", name: null })).toBe("Heron Bank was just taken.");
  });
});

describe("the chooser's list", () => {
  test("says how many sites are free for the yard while some are", () => {
    expect(lines(shown([{ is: "free" }, { is: "taken", name: "Ann" }]))).toContain("1 of 0 sites are free for you.");
  });

  test("when none is free: says so, and that no other town takes homes yet, as at launch", () => {
    const said = lines(
      shown([
        { is: "taken", name: "Ann" },
        { is: "cannot", why: "Too small" },
      ]),
    );
    expect(said).toContain("No site here is free for your yard.");
    expect(said).toContain("No other town takes homes yet.");
    expect(otherHomeTowns([])).toEqual([]);
  });

  test("when none is free and other towns take homes: names them", () => {
    expect(lines(shown([], ["Broadfield"]))).toContain("Broadfield takes homes too.");
    expect(lines(shown([], ["Broadfield", "Meadow", "Skyfall Edge"]))).toContain(
      "Broadfield, Meadow, and Skyfall Edge take homes too.",
    );
  });
});

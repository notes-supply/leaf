/**
 * What the signpost on the capital's square says (`signpost.ts`): for a player with no home, how many of
 * the capital's sites are free for their yard and the nearest by road, in the chooser's numbers and
 * names; while Leaf works it out, so; with none free, so and where else; with a home, how far it is.
 */
import { describe, expect, test } from "bun:test";

import { homesWords, signpostCard, yourHomeWords } from "./signpost.ts";
import type { Mark, SiteFacts } from "./sites.ts";

/** A site of the capital: its id, name, road from the square, and whether it is one of the larger ones. */
const site = (n: number, name: string, road: number, larger = false): SiteFacts => ({
  site: n,
  number: n,
  name,
  x: 0,
  y: 0,
  w: 60,
  h: 60,
  area: 3000,
  road,
  water: 0,
  wood: 0,
  next: [],
  larger,
});

const FACTS = [
  site(1, "Owl Close", 839),
  site(2, "Ash Lea", 913),
  site(3, "Robin Lea", 940),
  site(4, "Kestrel Lea", 300, true),
];
const marked = (free: readonly number[]): Map<number, Mark> =>
  new Map(FACTS.map((f) => [f.site, free.includes(f.site) ? { is: "free" } : { is: "taken", name: "Birchwood" }]));

describe("the signpost on the square", () => {
  test("says how many sites are free and the nearest home site by road, by name, in tiles", () => {
    expect(homesWords(FACTS, marked([1, 2, 4]), [])).toEqual([
      "3 of 4 sites are free.",
      "The nearest is Owl Close, 839 tiles away.",
    ]);
    // The nearest free one, whichever it is; a larger site only where no home site is free.
    expect(homesWords(FACTS, marked([2, 3]), [])[1]).toBe("The nearest is Ash Lea, 913 tiles away.");
    expect(homesWords(FACTS, marked([4]), [])[1]).toBe("The nearest is Kestrel Lea, 300 tiles away.");
  });

  test("while Leaf works it out, says so; with none free, so and where else homes are taken", () => {
    expect(homesWords(FACTS, null, [])).toEqual([
      "Working out which sites are free for your yard. This takes a few seconds.",
    ]);
    expect(homesWords(FACTS, marked([]), ["Broadfield"])).toEqual([
      "No site here is free for your yard.",
      "Broadfield takes homes too.",
    ]);
  });

  test("with a home, how far it is", () => {
    expect(yourHomeWords(912.6)).toEqual(["Your home is 913 tiles away."]);
    expect(yourHomeWords(1.2)).toEqual(["Your home is 1 tile away."]);
  });

  test("its card is the kit's: its title, what it says in one glance, and one gold button", () => {
    const d = signpostCard({
      title: "Homes",
      lines: ["3 of 4 sites are free.", "The nearest is Owl Close, 839 tiles away."],
      go: { words: "Choose your home", act: () => {} },
    });
    expect([d.name, d.glance]).toEqual(["Homes", "3 of 4 sites are free. The nearest is Owl Close, 839 tiles away."]);
    expect(d.actions?.map((a) => [a.label, a.look])).toEqual([["Choose your home", "sm"]]);
  });
});

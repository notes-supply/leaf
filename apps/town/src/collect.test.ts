import { describe, expect, test } from "bun:test";

import type { First, PullsView } from "@sequoia-leaf/pulls";
import type { BannerPerson } from "@sequoia-leaf/pulls/wire.ts";
import { BANNERS } from "@sequoia-leaf/raid/content/banners.ts";
import { catalogAt, prizeOf } from "@sequoia-leaf/raid/content/catalog.ts";
import { ALL_OPEN, CLOSES, eraAt, NEXUS_OPENS } from "@sequoia-leaf/raid/content/releases.ts";

import {
  arranged,
  ASKED,
  copiesLines,
  type Entry,
  gotLine,
  moved,
  shelfOf,
  tallyOf,
  toggled,
  TOP_FIRST,
  traitsOn,
  UNKNOWN,
  waysToGet,
} from "./collect.ts";

const NOW = Date.UTC(2026, 11, 10, 12);
const DAY = 86_400_000;
const got = (daysAgo: number, how: First["how"] = "pull", pool = "grove"): First => ({
  at: NOW - daysAgo * DAY,
  how,
  ...(how === "pull" ? { pool } : {}),
});
type Shown = Pick<PullsView, "have" | "first" | "showcase" | "era" | "open">;
const view = (have: Record<string, number>, first: Record<string, First> = {}, showcase: string[] = []): Shown => ({
  have,
  first,
  showcase,
  era: eraAt(NOW),
  open: BANNERS.filter((b) => b.from <= NOW && NOW < b.until).map(({ id, until }) => ({ id, until })),
});
const PEOPLE: readonly BannerPerson[] = BANNERS.map((b) => ({
  id: b.id,
  from: b.from,
  until: b.until,
  headliner: b.look === "skin" ? { id: `id-${b.id}`, name: "Mossback" } : null,
  called: [],
  cast: [],
}));
const names = (list: readonly Entry[]): string[] => list.map((e) => (e.owned ? e.name : `?${e.figure}`));
const byFigure = (shelf: readonly Entry[], figure: string): Entry => {
  const e = shelf.find((x) => x.figure === figure);
  if (!e) throw new Error(`${figure} is not on the shelf`);
  return e;
};

describe("the shelf", () => {
  const cat = catalogAt(eraAt(NOW));
  test("is every figure of the catalogue in the era Leaf's view is of, had or not, and none else", () => {
    const shelf = shelfOf(view({ "figure:greg": 3, "thing:rock": 1 }), PEOPLE, 0);
    expect(shelf.map((e) => e.figure)).toEqual([...cat.order]);
    expect(shelf.filter((e) => e.owned).map((e) => e.prize)).toEqual(["figure:greg"]);
    expect(shelfOf({ ...view({}), era: eraAt(0) }, PEOPLE, 0).length).toBeLessThan(shelf.length);
  });
  test("names what is had, with its rarity, copies and level, and calls the rest ?", () => {
    const shelf = shelfOf(view({ "figure:greg": 3, "headliner:banner-1": 1, "figure:moth": 9 }), PEOPLE, 0);
    expect(byFigure(shelf, "greg")).toMatchObject({ name: "Greg", rarity: "Treant", tier: "top", copies: 3, level: 2 });
    expect(byFigure(shelf, "banner-1")).toMatchObject({ name: "Mossback", rarity: "Yggdrasil", level: 0 });
    expect(byFigure(shelf, "moth")).toMatchObject({ copies: 9, level: 6 });
    expect(byFigure(shelf, "heron")).toMatchObject({ name: UNKNOWN, owned: false, copies: 0, rarity: "Dryad" });
  });
  test("marks what was first got since the last look, and nothing on a first look", () => {
    const have = { "figure:greg": 1, "figure:moth": 1, "figure:worm": 1 };
    const first = { "figure:greg": got(1), "figure:moth": got(5) };
    const fresh = (looked: number): string[] =>
      shelfOf(view(have, first), PEOPLE, looked)
        .filter((e) => e.fresh)
        .map((e) => e.figure);
    expect(fresh(NOW - 3 * DAY)).toEqual(["greg"]);
    expect(fresh(NOW - 9 * DAY)).toEqual(["moth", "greg"]);
    expect(fresh(0)).toEqual([]);
  });
  test("says where each stands in the showcase", () => {
    const shelf = shelfOf(view({ "figure:greg": 1, "figure:moth": 1 }, {}, ["figure:moth", "figure:greg"]), PEOPLE, 0);
    expect([byFigure(shelf, "moth").shown, byFigure(shelf, "greg").shown, byFigure(shelf, "worm").shown]).toEqual([
      0, 1, -1,
    ]);
  });
  test("is counted whole and by rarity, the rarest first", () => {
    const shelf = shelfOf(view({ "figure:greg": 1, "figure:moth": 2, "figure:worm": 1 }), PEOPLE, 0);
    const tally = tallyOf(shelf);
    expect([tally.owned, tally.of]).toEqual([3, cat.order.length]);
    expect(tally.by.map((r) => r.rarity)).toEqual([...TOP_FIRST]);
    expect(tally.by.find((r) => r.rarity === "Treant")?.owned).toBe(1);
    expect(tally.by.find((r) => r.rarity === "Leafkin")?.owned).toBe(2);
    expect(tally.by.reduce((sum, r) => sum + r.of, 0)).toBe(tally.of);
  });
});

describe("the shelf arranged", () => {
  const have = { "figure:greg": 1, "figure:moth": 1, "figure:worm": 2, "figure:badger": 1 };
  const first = { "figure:greg": got(4), "figure:moth": got(1), "figure:badger": got(2, "exchange") };
  const shelf = shelfOf(view(have, first), PEOPLE, 0);
  test("by rarity is a group for each, the rarest first, each in the catalogue's order", () => {
    const groups = arranged(shelf, ASKED);
    expect(groups.map((g) => g.rarity)).toEqual([...TOP_FIRST]);
    const leafkin = groups.at(-1);
    expect(leafkin?.entries.map((e) => e.figure)).toEqual(
      catalogAt(eraAt(NOW)).order.filter((id) => catalogAt(eraAt(NOW)).figures[id]?.prize === "Leafkin"),
    );
    expect([leafkin?.owned, leafkin?.of]).toEqual([2, leafkin?.entries.length ?? 0]);
  });
  test("shows only what is had, or only the gaps, and a rarity left with nothing is not shown", () => {
    const owned = arranged(shelf, { ...ASKED, show: "owned" });
    expect(owned.map((g) => [g.rarity, names(g.entries)])).toEqual([
      ["Treant", ["Greg"]],
      ["Dryad", ["Grudge"]],
      ["Leafkin", ["Moth", "Worm"]],
    ]);
    expect(owned[0]?.of).toBeGreaterThan(1);
    const missing = arranged(shelf, { ...ASKED, show: "missing" }).flatMap((g) => g.entries);
    expect(missing.some((e) => e.owned)).toBe(false);
    expect(missing.length + 4).toBe(shelf.length);
  });
  test("by a trait keeps the figures that have it, had or not", () => {
    const crabs = arranged(shelf, { ...ASKED, trait: "crab" }).flatMap((g) => g.entries);
    expect(crabs.length).toBeGreaterThan(3);
    expect(crabs.every((e) => e.traits.includes("crab"))).toBe(true);
    expect(arranged(shelf, { sort: "rarity", show: "owned", trait: "crab" })).toEqual([]);
  });
  test("newest is one row: what is had by when it was first got, then what has no date, then the gaps", () => {
    const [row, ...more] = arranged(shelf, { ...ASKED, sort: "newest" });
    expect(more).toEqual([]);
    expect(row?.rarity).toBeNull();
    expect(names(row?.entries.slice(0, 5) ?? [])).toEqual(["Moth", "Grudge", "Greg", "Worm", "?banner-1"]);
    expect([row?.owned, row?.of]).toEqual([4, shelf.length]);
  });
  test("by name is one row: what is had from A to Z, then the gaps, the rarest first", () => {
    const [row] = arranged(shelf, { ...ASKED, sort: "name" });
    expect(names(row?.entries.slice(0, 4) ?? [])).toEqual(["Greg", "Grudge", "Moth", "Worm"]);
    const gaps = row?.entries.slice(4).map((e) => TOP_FIRST.indexOf(e.rarity)) ?? [];
    expect(gaps).toEqual(gaps.toSorted((a, b) => a - b));
  });
  test("offers the traits its figures have, in the catalogue's order", () => {
    const traits = traitsOn(view({}), shelf);
    expect(traits.slice(0, 3).map((t) => t.name)).toEqual(["Ember", "Moss", "Mist"]);
    expect(new Set(traits.map((t) => t.id)).size).toBe(traits.length);
  });
});

describe("an opened card's words", () => {
  test("say when it was first got and how", () => {
    expect(gotLine(got(0), PEOPLE, "UTC")).toBe("First got 10 December, 12:00, pulled from Evergreen.");
    expect(gotLine(got(1, "pull", "penguin-month"), PEOPLE, "UTC")).toBe(
      "First got 9 December, 12:00, pulled from Penguin Month.",
    );
    expect(gotLine(got(1, "pull", "banner-1"), PEOPLE, "UTC")).toContain("pulled from Mossback's banner.");
    expect(gotLine(got(0, "exchange"), PEOPLE, "UTC")).toBe("First got 10 December, 12:00, for Seeds.");
    expect(gotLine(got(0, "grant"), PEOPLE, "UTC")).toBe("First got 10 December, 12:00, given by the guild.");
    expect(gotLine(null, PEOPLE)).toBe("First got before the Grove kept dates.");
  });
  test("say how many are had, the level that makes, and what the next copy changes", () => {
    expect(copiesLines(1)).toEqual([
      "You have 1. Level 0.",
      "The next copy makes it level 1: 3% more health and attack in a raid with your figures.",
    ]);
    expect(copiesLines(3)).toEqual([
      "You have 3: level 2, 6% more health and attack in a raid with your figures.",
      "The next copy makes it level 3: 9% more health and attack in a raid with your figures.",
    ]);
    expect(copiesLines(7)).toEqual([
      "You have 7: level 6, the highest. 18% more health and attack in a raid with your figures.",
    ]);
    expect(copiesLines(12)[0]).toContain("You have 12: level 6, the highest.");
  });
  test("say how one not had can be got: the Grove's pool, a banner that features it, Seeds", () => {
    const shelf = shelfOf(view({}), PEOPLE, 0);
    const ways = (figure: string, at = view({})): string[] => waysToGet(at, byFigure(shelf, figure), PEOPLE, "UTC");
    expect(ways("greg")).toEqual(["Pull it at the Grove. Treant is 0.8% of pulls, and this is 1 of 6."]);
    expect(ways("badger").at(-1)).toBe("Or 60 Seeds at the Grove, under Seeds.");
    expect(ways("crab40").at(-1)).toBe("Or 150 Seeds at the Grove, under Seeds.");
    expect(ways("flurry")).toContain("Featured in Penguin Month until 5 January, 00:00: likelier there.");
  });
  test("say a banner's top prize is that banner's, while it is open and once it has ended", () => {
    const shelf = shelfOf(view({}), PEOPLE, 0);
    const ways = (figure: string): string[] => waysToGet(view({}), byFigure(shelf, figure), PEOPLE, "UTC");
    expect(prizeOf("yule")).toBe("headliner:penguin-month");
    expect(ways("yule")).toEqual(["The top prize of Penguin Month, at the Grove. Open until 5 January, 00:00."]);
    expect(CLOSES["banner-1"]).toBeLessThan(NOW);
    expect(ways("banner-1")).toEqual(["Was the top prize of Mossback's banner. That banner has ended."]);
  });
  test("say a banner run again is open, not ended, for the same top prize", () => {
    const again: Shown = {
      ...view({}),
      era: eraAt(NEXUS_OPENS),
      open: [{ id: "groot-night-again", until: CLOSES["groot-night-again"] }],
    };
    const shelf = shelfOf(again, PEOPLE, 0);
    const ways = (figure: string): string[] => waysToGet(again, byFigure(shelf, figure), PEOPLE, "UTC");
    expect(ways("commodore")).toEqual(["The top prize of Groot Night, at the Grove. Open until 12 January, 00:00."]);
    expect(ways("ranger")).toEqual(["Featured in Groot Night until 12 January, 00:00: likelier there."]);
    expect(ways("lunamoth")).toEqual(["Was in Nexus of Light. That banner has ended."]);
  });
  test("say one no pool gives yet is in no pool", () => {
    const early = { ...view({}), era: eraAt(ALL_OPEN - DAY), open: [] };
    const shelf = shelfOf({ ...early, have: {}, first: {}, showcase: [] }, PEOPLE, 0);
    expect(waysToGet(early, byFigure(shelf, "seqwawa"), PEOPLE)).toEqual(["Not in a pool yet."]);
  });
});

describe("arranging the showcase", () => {
  const six = ["a", "b", "c", "d", "e", "f"];
  test("puts a figure at its end, takes one in it out, and holds no seventh", () => {
    expect(toggled(["a", "b"], "c")).toEqual(["a", "b", "c"]);
    expect(toggled(["a", "b", "c"], "b")).toEqual(["a", "c"]);
    expect(toggled(six, "g")).toEqual(six);
  });
  test("moves one to stand where it is dropped, the others closing up", () => {
    expect(moved(six, 0, 3)).toEqual(["b", "c", "d", "a", "e", "f"]);
    expect(moved(six, 5, 0)).toEqual(["f", "a", "b", "c", "d", "e"]);
    expect(moved(six, 2, 2)).toEqual(six);
    expect(moved(six, 1, 99)).toEqual(["a", "c", "d", "e", "f", "b"]);
  });
});

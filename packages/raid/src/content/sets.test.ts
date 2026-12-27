import { describe, expect, test } from "bun:test";

import { boardMet, keptBoard } from "../foe.ts";
import { heldOf, type Holding } from "../own.ts";
import type { Placed } from "../party.ts";
import { at as placed, partyOfFigures } from "../testkit.ts";
import { GROVE } from "./banners.ts";
import { available, type Catalog, catalogAt, catalogsOf, PATCHES, type Purpose, type Roster } from "./catalog.ts";
import type { FigureId, Stars } from "./figures.ts";
import type { Patch } from "./patch.ts";
import { type Era, eraOf, type ReleaseId, RELEASES } from "./releases.ts";

const NIGHT: readonly FigureId[] = ["worm", "leafling", "rock", "heron", "hearthcat"];
type Lists = Partial<
  Record<ReleaseId, { readonly retire?: readonly FigureId[]; readonly return?: readonly FigureId[] }>
>;
const LISTS: Lists = {
  "groot-night": { retire: [...NIGHT] },
  "penguin-month": { retire: ["slug"], return: ["heron"] },
};
const listed = (patches: readonly Patch[], lists: Lists): Patch[] =>
  patches.map((p) => {
    const more = lists[p.release];
    return more ? { ...p, figures: { ...p.figures, ...more } } : p;
  });
const TEST: readonly Catalog[] = catalogsOf(listed(PATCHES, LISTS));
const cat = (era: number): Catalog => {
  const c = TEST[era - 1];
  if (!c) throw new RangeError(`no era ${era}`);
  return c;
};
const ERAS: readonly Era[] = RELEASES.map((r) => eraOf(r.id));
const around = (release: ReleaseId): readonly [Catalog, Catalog] => [cat(eraOf(release) - 1), cat(eraOf(release))];

const among = (c: Catalog, p: Purpose, ids: readonly FigureId[]): FigureId[] =>
  available(c, p).filter((id) => ids.includes(id));
const fair = (c: Catalog, tier: 2 | 4) => available(c, { for: "stall", holds: [], figures: { pool: "fair" }, tier });
const strip = (c: Catalog) => ({ ...c, earlier: null });
const worm = (stars: Stars): { kind: FigureId; stars: Stars } => ({ kind: "worm", stars });
const offered = (c: Catalog, run: Holding): boolean =>
  available(c, { for: "stall", holds: heldOf(run), figures: { pool: "fair" }, tier: 1 }).includes("worm");
const OWN: Roster = Object.fromEntries([...NIGHT, "slug"].map((id) => [id, 2]));
const ones = (c: Catalog, roster: Roster, holds: readonly FigureId[] = []): boolean =>
  available(c, { for: "stall", holds, figures: { pool: "own", roster }, tier: 1 }).includes("worm");
const out = (release: ReleaseId): FigureId[] => {
  const c = catalogAt(eraOf(release));
  return c.order.filter((id) => c.figures[id]?.retired).toSorted();
};
const keptIn = (c: Catalog, figures: Placed[]) =>
  keptBoard({ era: c.era, sides: [partyOfFigures(figures), partyOfFigures([])] });
const met = (data: unknown) => ({ player: "p", name: "A member", of: 1, data });
const board = (c: Catalog) => met(keptIn(c, [placed("hearthcat", 3, 0)]));
const tierOf = (c: Catalog, id: FigureId) => c.figures[id]?.tier ?? 1;

describe("a release that retires", () => {
  const [before, then] = around("groot-night");
  const EVERYONES: readonly (readonly [string, (id: FigureId) => Purpose])[] = [
    [
      "the stall with everyone's figures",
      (id) => ({ for: "stall", holds: [], figures: { pool: "fair" }, tier: tierOf(then, id) }),
    ],
    ["a regular, a live table's seats too", () => ({ for: "regular" })],
    ["the carousel", (id) => ({ for: "carousel", tier: tierOf(then, id) })],
    ["the almanac for everyone", () => ({ for: "almanac" })],
    ["the almanac, the member's own", () => ({ for: "almanac" })],
  ];
  test.each(EVERYONES)("%s: has them in the era before, and none in the release's", (_name, purpose) => {
    for (const id of NIGHT) {
      expect([id, available(before, purpose(id)).includes(id)]).toEqual([id, true]);
      expect([id, available(then, purpose(id)).includes(id)]).toEqual([id, false]);
    }
  });
  test("the first pick: the Worm in the era before, and not in the release's", () => {
    expect([among(before, { for: "starter" }, NIGHT), among(then, { for: "starter" }, NIGHT)]).toEqual([["worm"], []]);
  });

  test("a run with the member's own figures sells what they own, at its level; the set's one-acorn figures to anyone", () => {
    for (const c of [before, then]) {
      for (const id of NIGHT) {
        expect(
          available(c, { for: "stall", holds: [], figures: { pool: "own", roster: OWN }, tier: tierOf(c, id) }),
        ).toContain(id);
      }
      expect(among(c, { for: "stall", holds: [], figures: { pool: "own", roster: {} }, tier: 4 }, NIGHT)).toEqual([]);
    }
    expect([ones(before, {}), ones(then, {}), ones(then, OWN), ones(then, {}, ["worm"])]).toEqual([
      true,
      false,
      true,
      true,
    ]);
    expect([
      boardMet(before, board(before)) !== null,
      boardMet(then, board(then)) !== null,
      boardMet(then, board(then), true) !== null,
    ]).toEqual([true, false, true]);
  });

  test("the pulls and the exchange keep them: the grove's, the banner's it opens, and Seeds", () => {
    for (const c of [before, then]) {
      for (const id of NIGHT) {
        const rarity = c.figures[id]?.prize ?? "Leafkin";
        expect(available(c, { for: "pull", pool: GROVE, rarity })).toContain(id);
      }
      expect(available(c, { for: "exchange" })).toContain("heron");
    }
    for (const id of NIGHT) {
      expect(
        available(then, { for: "pull", pool: "groot-night", rarity: then.figures[id]?.prize ?? "Leafkin" }),
      ).toContain(id);
    }
  });

  test("the almanac splits: the set, and the member's own retired apart, in your collection", () => {
    expect([
      among(before, { for: "collection", roster: OWN }, NIGHT),
      among(then, { for: "collection", roster: OWN }, NIGHT),
    ]).toEqual([[], [...NIGHT]]);
    expect(available(then, { for: "collection", roster: {} })).toEqual([]);
    const [set, kept] = [available(then, { for: "almanac" }), available(then, { for: "collection", roster: OWN })];
    expect(set.filter((id) => kept.includes(id))).toEqual([]);
  });

  test("its figures stay open, numbers and all: a run moved into its era keeps what it holds", () => {
    for (const id of NIGHT) {
      expect([then.figures[id]?.retired, then.figures[id]?.everyones]).toEqual([true, false]);
      const [made, real] = [then.figures[id], catalogAt(then.era).figures[id]];
      expect(made && { ...made, retired: false, everyones: true }).toEqual(
        real && { ...real, retired: false, everyones: true },
      );
    }
  });

  test("a run holding a Worm keeps being offered Worms until it sells them or takes one to three stars; a run with none never is", () => {
    const runs: readonly (readonly [string, Holding])[] = [
      ["one Worm on the bench", { board: [null], bench: [worm(1), null] }],
      ["a two-star Worm on the board", { board: [worm(2)], bench: [] }],
      ["a three-star Worm only", { board: [worm(3)], bench: [null] }],
      ["sold every Worm", { board: [null], bench: [null] }],
    ];
    expect(runs.map(([said, run]) => [said, offered(before, run), offered(then, run)])).toEqual([
      ["one Worm on the bench", true, true],
      ["a two-star Worm on the board", true, true],
      ["a three-star Worm only", true, false],
      ["sold every Worm", true, false],
    ]);
    const set = available(then, { for: "stall", holds: [], figures: { pool: "fair" }, tier: 1 });
    expect(available(then, { for: "stall", holds: ["worm", "rock"], figures: { pool: "fair" }, tier: 1 })).toEqual(
      then.order.filter((id) => set.includes(id) || id === "worm"),
    );
    for (const purpose of [
      { for: "starter" },
      { for: "regular" },
      { for: "carousel", tier: 1 },
      { for: "almanac" },
    ] as const) {
      expect(available(then, purpose)).not.toContain("worm");
    }
  });
});

describe("a kept board keeps the era it was fought in", () => {
  test("a run meets only boards kept in its own era; one kept before boards said so is gaz-stall's", () => {
    const [gaz, night] = [catalogAt(eraOf("gaz-stall")), catalogAt(eraOf("groot-night"))];
    const crab = [placed("crab7", 3, 0)];
    expect(keptIn(night, crab).era).toBe(night.era);
    expect([
      boardMet(night, met(keptIn(night, crab))) !== null,
      boardMet(night, met(keptIn(gaz, crab))) !== null,
      boardMet(gaz, met(keptIn(gaz, crab))) !== null,
      boardMet(gaz, met(keptIn(night, crab))) !== null,
    ]).toEqual([true, false, true, false]);
    const before = partyOfFigures(crab);
    expect([boardMet(gaz, met(before)) !== null, boardMet(night, met(before)) !== null]).toEqual([true, false]);
  });
});

describe("a release that brings one back", () => {
  const [before, then] = around("penguin-month");
  test("Reed is back in everyone's ways and out of the collection; Mosey leaves", () => {
    expect([fair(before, 4).includes("heron"), fair(then, 4).includes("heron")]).toEqual([false, true]);
    expect([fair(before, 2).includes("slug"), fair(then, 2).includes("slug")]).toEqual([true, false]);
    expect([
      available(before, { for: "regular" }).includes("heron"),
      available(then, { for: "regular" }).includes("heron"),
    ]).toEqual([false, true]);
    expect(available(then, { for: "collection", roster: OWN })).toEqual([
      "worm",
      "slug",
      "leafling",
      "rock",
      "hearthcat",
    ]);
    expect(available(then, { for: "almanac" })).toContain("heron");
    expect(among(then, { for: "regular" }, NIGHT)).toEqual(["heron"]);
  });
});

describe("the lists", () => {
  test("change nothing before the first release that has one", () => {
    for (const n of ERAS.filter((e) => e < eraOf("groot-night"))) expect(strip(cat(n))).toEqual(strip(catalogAt(n)));
    const LISTED = new Set<FigureId>([
      ...NIGHT,
      "slug",
      ...PATCHES.flatMap((p) => [...(p.figures?.retire ?? []), ...(p.figures?.return ?? [])]),
    ]);
    for (const n of ERAS.filter((e) => e >= eraOf("groot-night"))) {
      const [made, real] = [cat(n), catalogAt(n)];
      const moved = made.order.filter((id) => made.figures[id]?.everyones !== real.figures[id]?.everyones);
      expect(moved.every((id) => LISTED.has(id))).toBe(true);
      expect(made.order).toEqual(real.order);
    }
  });

  test("the content retires RAID-SETS.md's lists: nobody before Groot Night, then five a release", () => {
    const night: FigureId[] = ["emberkit", "cindernewt", "bushgnome", "heron", "hearthcat"];
    const penguins: FigureId[] = [...night, "barrowgnome", "glorp", "drizzlefrog", "fogowl", "apothecary"];
    const tree: FigureId[] = [...penguins, "peep", "kettle", "munch", "clutch", "whitefox"];
    expect(RELEASES.map((r) => [r.id, out(r.id)])).toEqual([
      ["base", []],
      ["groot", []],
      ["gaz-stall", []],
      ["groot-night", night.toSorted()],
      ["penguin-month", penguins.toSorted()],
      ["up-the-tree", tree.toSorted()],
      ["banner-1-ends", tree.toSorted()],
      ["groot-night-ends", tree.toSorted()],
      ["nexus", tree.toSorted()],
      ["penguin-month-ends", tree.toSorted()],
      ["groot-night-again-ends", tree.toSorted()],
      ["up-the-tree-ends", tree.toSorted()],
      ["nexus-ends", tree.toSorted()],
    ]);
  });

  const WRONG: readonly (readonly [string, Lists, string])[] = [
    ["retiring a figure the release brings", { "groot-night": { retire: ["peep"] } }, "not out before it"],
    ["retiring a headliner", { "groot-night": { retire: ["banner-1"] } }, "a headliner"],
    [
      "retiring one retired already",
      { "groot-night": { retire: ["worm"] }, "penguin-month": { retire: ["worm"] } },
      "retired already",
    ],
    ["retiring one twice in a release", { "groot-night": { retire: ["worm", "worm"] } }, "retired already"],
    ["one not retired, brought back", { "penguin-month": { return: ["worm"] } }, "not retired"],
    [
      "one brought back twice",
      { "groot-night": { retire: ["worm"] }, "penguin-month": { retire: ["slug"], return: ["worm", "worm"] } },
      "twice",
    ],
  ];
  test.each(WRONG)("%s stops the catalogue being made", (_name, lists, says) => {
    expect(() => catalogsOf(listed(PATCHES, lists))).toThrow(says);
  });
});

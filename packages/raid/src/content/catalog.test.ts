// A run and a sitting picked up across a release draw from the new era from their next move, and what was drawn before stays as drawn.
import { describe, expect, test } from "bun:test";

import { type Ctx, isRefused } from "@sequoia-leaf/core";

import { boardMet } from "../foe.ts";
import { RAID, type Table } from "../game.ts";
import { advance } from "../sitting/clock.ts";
import { command, openSitting } from "../sitting/commands.ts";
import type { Sitting } from "../sitting/sitting.ts";
import { abc, at as placed, partyOfFigures } from "../testkit.ts";
import { type Banner, BANNERS, GROVE } from "./banners.ts";
import {
  available,
  type Catalog,
  catalogAt,
  everyFigure,
  type Figure,
  PATCHES,
  prizeOf,
  type Purpose,
  RARITY_IDS,
  type Roster,
} from "./catalog.ts";
import { FIGURE_IDS, type FigureId, isFigureId, TIERS } from "./figures.ts";
import { MEMBER_IDS, PEOPLE_IDS } from "./members.ts";
import { ALL_OPEN, type Era, eraAt, eraOf, LAST_ERA, LEGACY_ERA, type ReleaseId, RELEASES } from "./releases.ts";

const releaseOf = (id: ReleaseId) => RELEASES.find((r) => r.id === id) ?? RELEASES[0];
const DATED = RELEASES.filter((r) => r.at > 0);
const OPENINGS = [...new Set(DATED.map((r) => r.at))].map((at) => ({
  at,
  ids: DATED.filter((r) => r.at === at).map((r) => r.id),
}));
const MOMENTS = OPENINGS.flatMap(({ at, ids }) => [
  { t: at - 1, said: `a millisecond before ${ids.join(", ")}` },
  { t: at, said: `at ${ids.join(", ")}` },
]);

describe("the releases", () => {
  test("open in order on Leaf's clock: the base, the expansion's first and gaz-stall at once, the three banners' together, and each banner's close on its day", () => {
    const all = Date.UTC(2026, 11, 6);
    expect(RELEASES.map((r) => [r.id, r.at])).toEqual([
      ["base", 0],
      ["groot", 0],
      ["gaz-stall", 0],
      ["groot-night", all],
      ["penguin-month", all],
      ["up-the-tree", all],
      ["banner-1-ends", Date.UTC(2026, 11, 8)],
      ["groot-night-ends", Date.UTC(2026, 11, 22)],
      ["nexus", Date.UTC(2026, 11, 29)],
      ["penguin-month-ends", Date.UTC(2027, 0, 5)],
      ["groot-night-again-ends", Date.UTC(2027, 0, 12)],
      ["up-the-tree-ends", Date.UTC(2027, 0, 19)],
      ["nexus-ends", Date.UTC(2027, 0, 26)],
    ]);
    expect(ALL_OPEN).toBe(all);
    expect(RELEASES.map((r) => r.at)).toEqual(RELEASES.map((r) => r.at).toSorted((a, b) => a - b));
    for (const { at } of OPENINGS) {
      const [before, by] = [RELEASES.filter((r) => r.at < at).length, RELEASES.filter((r) => r.at <= at).length];
      expect([eraAt(at - 1), eraAt(at)].map(Number)).toEqual([before, by]);
    }
    expect(OPENINGS.map(({ at }) => Number(eraAt(at)))).toEqual([6, 7, 8, 9, 10, 11, 12, 13]);
    // What no era means stays the era of the expansion's first release, whatever opens after it; the era live today, gaz-stall's, keeps its number.
    expect([eraAt(0), eraAt(ALL_OPEN - 1), LEGACY_ERA, LAST_ERA, eraAt(Number.MAX_SAFE_INTEGER)]).toEqual([
      eraOf("gaz-stall"),
      eraOf("gaz-stall"),
      eraOf("groot"),
      eraOf("nexus-ends"),
      eraOf("nexus-ends"),
    ]);
    expect([LEGACY_ERA, eraOf("gaz-stall")].map(Number)).toEqual([2, 3]);
  });

  test("eras only grow with Leaf's clock, and an era two releases share a moment with is live at no moment", () => {
    const times = [0, ...DATED.flatMap((r) => [r.at - 1, r.at, r.at + 1])].toSorted((a, b) => a - b);
    const eras = times.map(eraAt);
    expect(eras.every((era, i) => i === 0 || era >= (eras[i - 1] ?? era))).toBe(true);
    const live = new Set(eras.map(Number));
    expect(RELEASES.map((r) => [r.id, live.has(eraOf(r.id))])).toEqual([
      ["base", false],
      ["groot", false],
      ["gaz-stall", true],
      ["groot-night", false],
      ["penguin-month", false],
      ["up-the-tree", true],
      ["banner-1-ends", true],
      ["groot-night-ends", true],
      ["nexus", true],
      ["penguin-month-ends", true],
      ["groot-night-again-ends", true],
      ["up-the-tree-ends", true],
      ["nexus-ends", true],
    ]);
  });

  test("the releases that close a banner bring nothing: their eras' catalogues are the last release's that brought something, but for who is everyone's", () => {
    const closes = [
      ["up-the-tree", "banner-1-ends"],
      ["up-the-tree", "groot-night-ends"],
      ["nexus", "penguin-month-ends"],
      ["nexus", "groot-night-again-ends"],
      ["nexus", "up-the-tree-ends"],
      ["nexus", "nexus-ends"],
    ] as const;
    for (const [brought, id] of closes) {
      const tree = catalogAt(eraOf(brought));
      const cat = catalogAt(eraOf(id));
      expect([id, cat.order, cat.traits, cat.items, cat.boons, cat.ids, cat.fight]).toEqual([
        id,
        tree.order,
        tree.traits,
        tree.items,
        tree.boons,
        tree.ids,
        tree.fight,
      ]);
      expect(PATCHES.some((p) => p.release === id)).toBe(false);
    }
  });
});

describe("the catalogue", () => {
  test("draws in the order it drew in when eras came in, which each era only adds to; every figure has a release", () => {
    const night: readonly FigureId[] = ["peep", "crab31", "munch", "clutch", "crab8", "commodore"];
    const penguins: readonly FigureId[] = ["dibs", "jet", "larp", "flurry", "pomp", "yule"];
    const tree: readonly FigureId[] = ["vi", "flop", "bhlue", "ace", "unc", "leetanns"];
    const later = [...night, ...penguins, ...tree, ...PEOPLE_IDS];
    const drawn = [...FIGURE_IDS, ...MEMBER_IDS].filter((id) => !later.includes(id));
    expect(catalogAt(LEGACY_ERA).order).toEqual(drawn);
    expect(catalogAt(eraOf("base")).order).toEqual(drawn.filter((id) => id !== "seqwawa"));
    expect(catalogAt(eraOf("groot-night")).order).toEqual([...drawn, ...night]);
    expect(catalogAt(eraOf("penguin-month")).order).toEqual([...drawn, ...night, ...penguins]);
    expect(catalogAt(eraOf("up-the-tree")).order).toEqual([...drawn, ...night, ...penguins, ...tree]);
    expect(catalogAt(LAST_ERA).order).toEqual([...drawn, ...later]);
    for (const [r, next] of RELEASES.slice(1).map((n, i) => [RELEASES[i] ?? n, n] as const)) {
      const [was, is] = [catalogAt(eraOf(r.id)), catalogAt(eraOf(next.id))];
      expect(is.order.filter((id) => was.order.includes(id))).toEqual([...was.order]);
      if (was.era >= LEGACY_ERA) expect(is.order.slice(0, was.order.length)).toEqual([...was.order]);
    }
    expect(abc(everyFigure())).toEqual(abc([...FIGURE_IDS, ...MEMBER_IDS]));
    expect(everyFigure().every(isFigureId)).toBe(true);
  });
  test("gives each figure the rarity the pulls give it as, and a banner's headliner to whoever pulls it", () => {
    const base = catalogAt(eraOf("base"));
    const by = (prize: string) => base.order.filter((id) => base.figures[id]?.prize === prize);
    expect(RARITY_IDS.map((r) => by(r).length)).toEqual([7, 7, 6, 3, 2, 3, 1]);
    expect([by("Druid"), by("Yggdrasil")]).toEqual([["crab40", "apothecary"], ["banner-1"]]);
    for (const banner of BANNERS) {
      expect(banner.from).toBeGreaterThanOrEqual(releaseOf(banner.opens).at);
      expect(catalogAt(eraOf(banner.opens)).figures[banner.headliner]?.access).toEqual({
        headliner: banner.again ?? banner.id,
      });
      if (banner.again !== undefined) continue;
      const before = RELEASES[RELEASES.findIndex((r) => r.id === banner.opens) - 1];
      if (before) expect(catalogAt(eraOf(before.id)).figures[banner.headliner]).toBeUndefined();
    }
  });
});

const opens = (f: Figure): number => releaseOf(f.since).at;
function joiningRelease(f: Figure): number {
  const at = RELEASES.findIndex((r) => r.id === f.since);
  if (RELEASES[at]?.joins === "opening") return at;
  const next = RELEASES.findIndex((n, i) => i > at && n.joins === "opening");
  return next < 0 ? Infinity : next;
}
const joins = (f: Figure): number => RELEASES[joiningRelease(f)]?.at ?? Infinity;
const orderOf = (id: ReleaseId): number => RELEASES.findIndex((r) => r.id === id);
const EVERYTHING: Roster = Object.fromEntries(everyFigure().map((id) => [id, 0]));
const shared = (f: Figure): boolean => f.access === "shared";
const openAt = (banner: Banner, t: number): boolean => banner.from <= t && t < banner.until;
function retiredAt(id: FigureId, t: number): boolean {
  let out = false;
  for (const r of RELEASES.filter((each) => each.at <= t)) {
    const figures = PATCHES.find((p) => p.release === r.id)?.figures;
    if (figures?.retire?.includes(id)) out = true;
    if (figures?.return?.includes(id)) out = false;
  }
  return out;
}
function everyones({ access }: Figure, t: number, id: FigureId): boolean {
  if (access === "shared") return !retiredAt(id, t);
  return access !== "people" && BANNERS.some((b) => b.headliner === id && openAt(b, t));
}

interface Case {
  readonly name: string;
  readonly purpose: Purpose;
  readonly suits: (f: Figure, t: number, id: FigureId) => boolean;
  readonly from: (f: Figure) => number;
}
const CASES: readonly Case[] = [
  ...TIERS.map((tier): Case => ({
    name: `the stall at ${tier} acorns`,
    purpose: { for: "stall", holds: [], figures: { pool: "fair" }, tier },
    suits: (f, t, id) => everyones(f, t, id) && f.tier === tier,
    from: opens,
  })),
  ...TIERS.map((tier): Case => ({
    name: `the stall at ${tier} acorns, with every figure pulled`,
    purpose: { for: "stall", holds: [], figures: { pool: "own", roster: EVERYTHING }, tier },
    suits: (f) => f.tier === tier,
    from: opens,
  })),
  {
    name: "the first pick",
    purpose: { for: "starter" },
    suits: (f, t, id) => everyones(f, t, id) && f.tier === 1,
    from: opens,
  },
  { name: "a regular", purpose: { for: "regular" }, suits: everyones, from: opens },
  ...TIERS.map((tier): Case => ({
    name: `the carousel at ${tier} acorns`,
    purpose: { for: "carousel", tier },
    suits: (f, t, id) => everyones(f, t, id) && f.tier === tier,
    from: opens,
  })),
  ...RARITY_IDS.map((rarity): Case => ({
    name: `the grove's ${rarity}`,
    purpose: { for: "pull", pool: GROVE, rarity },
    suits: (f) => shared(f) && f.prize === rarity,
    from: joins,
  })),
  ...BANNERS.flatMap((banner) =>
    RARITY_IDS.map((rarity): Case => ({
      name: `${banner.id}'s ${rarity}`,
      purpose: { for: "pull", pool: banner.id, rarity },
      suits: (f, _t, id) =>
        rarity === "Yggdrasil"
          ? banner.headliner === id
          : f.prize === rarity && (shared(f) || (f.access === "people" && banner.featured.includes(id))),
      from: (f) =>
        rarity === "Yggdrasil" || joiningRelease(f) <= orderOf(banner.opens)
          ? Math.max(opens(f), releaseOf(banner.opens).at)
          : Infinity,
    })),
  ),
  {
    name: "the exchange",
    purpose: { for: "exchange" },
    suits: (f) => shared(f) && (f.prize === "Dryad" || f.prize === "Druid"),
    from: joins,
  },
  { name: "the almanac", purpose: { for: "almanac" }, suits: everyones, from: opens },
  {
    name: "the almanac's collection, every figure pulled",
    purpose: { for: "collection", roster: EVERYTHING },
    suits: (f, t, id) => !everyones(f, t, id),
    from: opens,
  },
];

function differing(eras: (era: Era) => Catalog, ever: Catalog): string[] {
  return MOMENTS.flatMap(({ t, said }) =>
    CASES.flatMap((c) => {
      const want = ever.order.filter((id) => {
        const f = ever.figures[id];
        return f !== undefined && c.suits(f, t, id) && c.from(f) <= t;
      });
      const got = available(eras(eraAt(t)), c.purpose);
      return abc(got).join() === abc(want).join() ? [] : [`${c.name}, ${said}: ${got.join(" ")} for ${want.join(" ")}`];
    }),
  );
}

const MOVED: Partial<Record<FigureId, ReleaseId>> = {
  greg: "groot",
  heron: "groot-night",
  mossmote: "groot-night",
  jay: "penguin-month",
  rock: "up-the-tree",
};
function madeUp(era: Era): Catalog {
  const real = catalogAt(LAST_ERA);
  const figures: Partial<Record<FigureId, Figure>> = {};
  const order: FigureId[] = [];
  for (const { id: release } of RELEASES.slice(0, era)) {
    for (const id of real.order) {
      const f = real.figures[id];
      const since = MOVED[id] ?? f?.since;
      if (!f || since !== release) continue;
      const now = catalogAt(era).figures[id];
      figures[id] = { ...f, since, everyones: now?.everyones ?? f.everyones, retired: now?.retired ?? f.retired };
      order.push(id);
    }
  }
  return { ...catalogAt(era), figures, order, earlier: madeUp };
}

const HEADLINERS = [...new Set(BANNERS.map((b) => b.headliner))];
function everyonesWays(cat: Catalog): Record<string, FigureId[]> {
  const of = (ids: readonly FigureId[]): FigureId[] => ids.filter((id) => HEADLINERS.includes(id));
  const met = (id: FigureId): boolean =>
    cat.figures[id] !== undefined &&
    boardMet(cat, {
      player: "p",
      name: "A member",
      of: 1,
      data: { ...partyOfFigures([placed(id, 3, 0)]), era: cat.era },
    }) !== null;
  return {
    stall: of(available(cat, { for: "stall", holds: [], figures: { pool: "fair" }, tier: 5 })),
    regular: of(available(cat, { for: "regular" })),
    carousel: of(available(cat, { for: "carousel", tier: 5 })),
    starter: of(available(cat, { for: "starter" })),
    almanac: of(available(cat, { for: "almanac" })),
    met: HEADLINERS.filter(met),
  };
}
const groveTreants = (release: ReleaseId) =>
  available(catalogAt(eraOf(release)), { for: "pull", pool: GROVE, rarity: "Treant" });
const all = (...ids: FigureId[]) => ({ stall: ids, regular: ids, carousel: ids, starter: [], almanac: ids, met: ids });

describe("a headliner is everyone's only while its banner is open", () => {
  test("every banner opens and closes on a release's moment, but the first's opening, inside gaz-stall's era", () => {
    const moments = new Set<number>(RELEASES.map((r) => r.at));
    const off = BANNERS.flatMap((b) => [
      ...(moments.has(b.from) ? [] : [`${b.id} from`]),
      ...(moments.has(b.until) ? [] : [`${b.id} until`]),
    ]);
    expect(off).toEqual(["banner-1 from"]);
    const first = BANNERS.find((b) => b.id === "banner-1");
    expect(first && eraAt(first.from)).toBe(eraOf("gaz-stall"));
  });

  test("era by era: owners' only before gaz-stall, gaz alone, then the four together, one fewer as each closes", () => {
    expect(RELEASES.map((r) => everyonesWays(catalogAt(eraOf(r.id))))).toEqual([
      all(),
      all(),
      all("banner-1"),
      all(),
      all(),
      all("banner-1", "commodore", "yule", "leetanns"),
      all("commodore", "yule", "leetanns"),
      all("yule", "leetanns"),
      all("commodore", "yule", "leetanns", "firstlight"),
      all("commodore", "leetanns", "firstlight"),
      all("leetanns", "firstlight"),
      all("firstlight"),
      all(),
    ]);
  });

  test("a millisecond before each release and at it, as Leaf's clock has the era", () => {
    const got = MOMENTS.map(({ t, said }) => [said, everyonesWays(catalogAt(eraAt(t)))]);
    const want = MOMENTS.map(({ t, said }) => [
      said,
      all(...HEADLINERS.filter((id) => BANNERS.some((b) => b.headliner === id && openAt(b, t)))),
    ]);
    expect(got).toEqual(want);
    expect(got.slice(0, 4)).toEqual([
      ["a millisecond before groot-night, penguin-month, up-the-tree", all("banner-1")],
      ["at groot-night, penguin-month, up-the-tree", all("banner-1", "commodore", "yule", "leetanns")],
      ["a millisecond before banner-1-ends", all("banner-1", "commodore", "yule", "leetanns")],
      ["at banner-1-ends", all("commodore", "yule", "leetanns")],
    ]);
  });

  test("a member who pulled one keeps it for a run with their own figures, at every era, and nobody else has it there", () => {
    for (const r of RELEASES) {
      const cat = catalogAt(eraOf(r.id));
      const own = (roster: Roster): readonly FigureId[] =>
        available(cat, { for: "stall", holds: [], figures: { pool: "own", roster }, tier: 5 });
      expect([own({ "banner-1": 2 }), own({ greg: 0 })]).toEqual([["banner-1"], ["greg"]]);
      const kept = [
        available(cat, { for: "almanac" }),
        available(cat, { for: "collection", roster: { "banner-1": 2 } }),
      ];
      expect(kept.flat().filter((id) => id === "banner-1")).toEqual(["banner-1"]);
      const data = { ...partyOfFigures([placed("banner-1", 3, 0, 1)]), era: cat.era };
      const board = { player: "p", name: "A member", of: 1, data };
      expect(boardMet(cat, board, true)).not.toBeNull();
      expect(cat.figures["banner-1"]?.access).toEqual({ headliner: "banner-1" });
    }
    expect([groveTreants("gaz-stall").includes("seqwawa"), groveTreants("groot-night").includes("seqwawa")]).toEqual([
      false,
      true,
    ]);
  });
});

describe("people on a banner", () => {
  const cat = catalogAt(eraOf("nexus"));
  const pulled = (pool: string): FigureId[] =>
    RARITY_IDS.flatMap((rarity) => available(cat, { for: "pull", pool, rarity })).filter(
      (id) => cat.figures[id]?.access === "people",
    );
  test("come out of the banners that feature them and nowhere else, not the grove nor Seeds", () => {
    for (const b of BANNERS)
      expect([b.id, abc(pulled(b.id))]).toEqual([
        b.id,
        abc(b.featured.filter((id) => cat.figures[id]?.access === "people")),
      ]);
    expect([
      pulled(GROVE),
      available(cat, { for: "exchange" }).filter((id) => PEOPLE_IDS.some((p) => p === id)),
    ]).toEqual([[], []]);
    const featured = new Set([...HEADLINERS, ...BANNERS.flatMap((b) => b.featured)]);
    expect(PEOPLE_IDS.filter((id) => !featured.has(id))).toEqual([]);
  });
  test("are on nobody's stall but their owner's", () => {
    const five = (figures: Extract<Purpose, { for: "stall" }>["figures"]) =>
      available(cat, { for: "stall", holds: [], figures, tier: 5 });
    expect(five({ pool: "fair" })).not.toContain("lunamoth");
    expect(five({ pool: "own", roster: { lunamoth: 0 } })).toEqual(["lunamoth"]);
  });
  test("one person on two banners is one figure, and a banner run again gives the same headliner's prize", () => {
    expect([pulled("nexus").includes("suit"), pulled("groot-night-again").includes("suit")]).toEqual([true, true]);
    const top = (pool: string) => available(cat, { for: "pull", pool, rarity: "Yggdrasil" }).map(prizeOf);
    expect([top("groot-night"), top("groot-night-again")]).toEqual([
      ["headliner:groot-night"],
      ["headliner:groot-night"],
    ]);
  });
});

describe("a millisecond before each release, and at it", () => {
  test("every stall, first pick, regular, carousel, pull, the exchange and the almanac give what is open then", () => {
    expect(differing(catalogAt, catalogAt(LAST_ERA))).toEqual([]);
  });
  test("and so they would if the releases brought figures: a made-up spread of them", () => {
    expect(differing(madeUp, madeUp(LAST_ERA))).toEqual([]);
    const night = releaseOf("groot-night").at;
    const [before, at] = [madeUp(eraAt(night - 1)), madeUp(eraAt(night))];
    const five: Purpose = { for: "stall", holds: [], figures: { pool: "fair" }, tier: 5 };
    const treants: Purpose = { for: "pull", pool: GROVE, rarity: "Treant" };
    expect([available(before, five).includes("greg"), available(before, treants).includes("greg")]).toEqual([
      true,
      false,
    ]);
    expect(available(at, treants)).toContain("greg");
    expect(available(at, { for: "pull", pool: "banner-1", rarity: "Treant" })).not.toContain("greg");
    expect([available(before, { for: "regular" }), available(before, { for: "exchange" })].flat()).not.toContain(
      "heron",
    );
    expect(available(at, { for: "exchange" })).toContain("heron");
    expect(available(at, { for: "starter" })).toContain("mossmote");
  });
});

const ctxAt = (now: number, seed = 1): Ctx => ({
  now,
  player: { id: "10000000-0000-0000-0000-00000000ca7a", guest: false },
  seed,
  room: 1e9,
  awards: [],
  postcards: {},
});
function done(table: Table, c: unknown, now: number, seed = 1): Table {
  const read = RAID.command(c);
  if (!read) throw new Error(`no command ${JSON.stringify(c)}`);
  const answer = RAID.apply(table, read, ctxAt(now, seed));
  if (isRefused(answer)) throw new Error(`refused ${JSON.stringify(c)}: ${answer.refused}`);
  return answer.state;
}

const seats = (t: Sitting): Era[] => t.seats.map((seat) => seat.run.era);

describe("picked up across a release", () => {
  test.each(OPENINGS.map((o) => [o.ids.join(", "), o.at] as const))(
    "a run moves into the era of %s with its next command; what it drew and the fight it locked stay as they were",
    (_id, at) => {
      let table = RAID.create(ctxAt(at - 1));
      for (const c of [{ do: "start", trail: 0 }, { do: "choose", option: 0 }, { do: "fight" }])
        table = done(table, c, at - 1);
      const [old, now] = [eraAt(at - 1), eraAt(at)];
      expect([
        table.era,
        table.held.main?.era,
        table.held.main?.stage.phase === "fight" && table.held.main.stage.fight.setup.era,
      ]).toEqual([old, old, old]);
      const later = RAID.advance(table, ctxAt(at));
      expect([later.era, RAID.view(later, ctxAt(at)).era, later.held.main?.era]).toEqual([now, now, old]);
      expect(later.held.main?.stall).toEqual(table.held.main?.stall);
      const taken = done(later, { do: "take" }, at);
      expect([taken.held.main?.era, taken.held.main?.last?.era]).toEqual([now, old]);
      const sold = new Set(
        TIERS.flatMap((tier) =>
          available(catalogAt(now), { for: "stall", holds: [], figures: { pool: "fair" }, tier }),
        ),
      );
      expect((taken.held.main?.stall ?? []).filter((kind) => kind !== null && !sold.has(kind))).toEqual([]);
    },
  );

  test.each(OPENINGS.map((o) => [o.ids.join(", "), o.at] as const))(
    "a sitting takes the era of %s at the first deadline at or after it, in one call or many",
    (_id, at) => {
      const member = { id: "10000000-0000-0000-0000-00000000ca7b", name: "A member" };
      const opened = openSitting({ now: at - 90_000, seed: 3, player: member });
      const started = command(opened, { do: "start" }, { now: at - 90_000, seed: 4, player: member });
      if (!started.ok) throw new Error(started.why);
      const old = eraAt(at - 1);
      expect([started.sitting.era, ...seats(started.sitting)]).toEqual(Array.from({ length: 9 }, () => old));
      let stepped = started.sitting;
      for (let now = at - 90_000; now <= at + 120_000; now += 1000) stepped = advance(stepped, now);
      const once = advance(started.sitting, at + 120_000);
      expect(once).toEqual(stepped);
      expect([once.era, ...seats(once)]).toEqual(Array.from({ length: 9 }, () => eraAt(at)));
      expect(advance(started.sitting, at - 1).era).toBe(old);
    },
  );
});

describe("a live table across a release", () => {
  test.each(OPENINGS.map((o) => [o.ids.join(", "), o.at] as const))(
    "plans a room begun before %s in the era it began in, the regulars' lock too; the next room is the new era's",
    (_id, at) => {
      const member = { id: "10000000-0000-0000-0000-00000000ca7c", name: "A member" };
      const opened = openSitting({ now: at - 20_000, seed: 5, player: member });
      const started = command(opened, { do: "start" }, { now: at - 20_000, seed: 6, player: member });
      if (!started.ok) throw new Error(started.why);
      const [old, now] = [eraAt(at - 1), eraAt(at)];
      const planning = advance(started.sitting, at - 1);
      expect([planning.stage.at, planning.era]).toEqual(["plan", old]);
      const lock = planning.stage.at === "plan" ? planning.stage.until : 0;
      expect(lock).toBeGreaterThan(at);
      const rerolled = command(planning, { do: "rustle" }, { now: at + 1000, seed: 7, player: member });
      if (!rerolled.ok) throw new Error(rerolled.why);
      expect([rerolled.sitting.era, rerolled.sitting.seats[0]?.run.era]).toEqual([old, old]);
      const locked = advance(rerolled.sitting, lock);
      expect(locked.stage.at).toBe("fight");
      const setups = locked.seats.flatMap((seat) =>
        seat.run.stage.phase === "fight" ? [seat.run.stage.fight.setup.era] : [],
      );
      expect(setups).toEqual(Array.from({ length: 8 }, () => old));
      expect([locked.era, ...seats(locked)]).toEqual(Array.from({ length: 9 }, () => now));
    },
  );
});

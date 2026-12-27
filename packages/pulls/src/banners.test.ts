/**
 * Several banners open at once: from `ALL_OPEN` gaz's, Groot Night's, Penguin Month's and Up The
 * Tree's, until each closes on its own day. Each keeps the pool, featured figures and headliner it
 * was designed with; the count towards a top prize and the 50/50's guarantee are one, shared by
 * every banner (`Pulls.counters.banner`), and the grove's are its own.
 */
import { describe, expect, it } from "bun:test";

import { type Ctx, isRefused } from "@sequoia-leaf/core";
import { catalogAt, everyPerson, everyShared, prizeOf } from "@sequoia-leaf/raid/content/catalog.ts";
import { ALL_OPEN, CLOSES, eraAt, eraOf, NEXUS_OPENS } from "@sequoia-leaf/raid/content/releases.ts";

import {
  BANNERS,
  type Counters,
  featuredOf,
  headliner,
  openBanners,
  prizesOf,
  type Pulled,
  PULLS,
  type Pulls,
  type PullsCommand,
  RARITIES,
  rarityOf,
  RATES,
} from "./game.ts";

/** A minute after the three open: all four banners are. */
const AT = ALL_OPEN + 60_000;
const ctx = (now = AT, seed = 7): Ctx => ({
  now,
  player: { id: "mossback", guest: false },
  seed,
  room: 0,
  awards: [],
  postcards: {},
});
const counters = (top = 0, mid = 0, owed = false): Counters => ({ top, mid, owed });
/** A pull from a pool, shown the prizes of the era at `shown` (`AT`'s, unless said). */
const pull = (pool: string, n: 1 | 10 = 1, shown = AT): PullsCommand => ({
  do: "pull",
  pool,
  n,
  with: "leaf",
  era: eraAt(shown),
});
/** A player who started before the banners opened, with the counters given. */
const player = (banner = counters(), grove = counters(5, 2)): Pulls => ({
  ...PULLS.create(ctx(Date.UTC(2026, 10, 25))),
  counters: { grove, banner },
});
function done(state: Pulls, c: PullsCommand, at = ctx()) {
  const answer = PULLS.apply(state, c, at);
  if (isRefused(answer)) throw new Error(`Refused: ${answer.refused}`);
  return answer;
}
const IDS = ["banner-1", "groot-night", "penguin-month", "up-the-tree"] as const;
const isTop = (p: Pulled): boolean => {
  const rarity = rarityOf(p.prize);
  return rarity !== undefined && RARITIES[rarity].tier === "top";
};
/**
 * Where the count stands after these pulls, if each pull's `top` follows the one before it, banner
 * after banner: one more, or 1 after a top-tier prize; null if one does not.
 */
function carried(history: readonly Pulled[], from: number): number | null {
  let top = from;
  for (const p of history) {
    if (p.top !== top + 1) return null;
    top = isTop(p) ? 0 : p.top;
  }
  return top;
}

/** A staff grant of one copy of a prize. */
const grant = (prize: string) => ({ do: "grant", prize, copies: 1, by: "steward", name: "Steward" }) as const;

describe("several banners open at once", () => {
  it("are all four from the moment the three open, listed the one closing soonest first", () => {
    expect(openBanners(AT).map((b) => b.id)).toEqual([...IDS]);
    expect(PULLS.view(player(), ctx()).open).toEqual([
      { id: "banner-1", until: CLOSES["banner-1"] },
      { id: "groot-night", until: CLOSES["groot-night"] },
      { id: "penguin-month", until: CLOSES["penguin-month"] },
      { id: "up-the-tree", until: CLOSES["up-the-tree"] },
    ]);
  });

  it("each keep the pool, featured figures and headliner they were designed with; the grove has every figure and no headliner", () => {
    const cat = catalogAt(eraAt(AT));
    // Each pool as it would have been in its own release's era, the era it was designed to open in.
    for (const b of BANNERS.filter(({ id }) => IDS.some((known) => known === id)))
      expect([b.id, prizesOf(cat, b.id)]).toEqual([b.id, prizesOf(catalogAt(eraOf(b.opens)), b.id)]);
    const sizes = (pool: string) => Object.values(prizesOf(cat, pool)).map((list) => list.length);
    expect(IDS.map((id) => [id, sizes(id), prizesOf(cat, id).Yggdrasil])).toEqual([
      ["banner-1", [7, 7, 6, 3, 2, 3, 1], [headliner("banner-1")]],
      ["groot-night", [8, 7, 8, 3, 3, 5, 1], [headliner("groot-night")]],
      ["penguin-month", [9, 8, 9, 4, 4, 5, 1], [headliner("penguin-month")]],
      ["up-the-tree", [10, 9, 10, 5, 4, 6, 1], [headliner("up-the-tree")]],
    ]);
    expect(IDS.map((id) => [id, featuredOf(cat, id).map((f) => [f.id, f.rarity])])).toEqual([
      ["banner-1", []],
      [
        "groot-night",
        [
          ["crab8", "Treant"],
          ["clutch", "Druid"],
          ["crab31", "Sprite"],
          ["munch", "Sprite"],
          ["peep", "Leafkin"],
          ["seqwawa", "Treant"],
        ],
      ],
      [
        "penguin-month",
        [
          ["flurry", "Druid"],
          ["pomp", "Dryad"],
          ["larp", "Sprite"],
          ["jet", "Sapling"],
          ["dibs", "Leafkin"],
        ],
      ],
      [
        "up-the-tree",
        [
          ["unc", "Treant"],
          ["ace", "Dryad"],
          ["bhlue", "Sprite"],
          ["flop", "Sapling"],
          ["vi", "Leafkin"],
        ],
      ],
    ]);
    // Every figure of the grove there is, each at its rarity, and no headliner: Peep, Munch and Clutch, out of
    // normal mode at once, among them.
    const grove = prizesOf(cat, "grove");
    expect(Object.values(grove).flat().toSorted()).toEqual(everyShared().map(prizeOf).toSorted());
    expect(grove.Yggdrasil).toEqual([]);
    expect(["figure:peep", "figure:munch", "figure:clutch"].every((p) => Object.values(grove).flat().includes(p))).toBe(
      true,
    );
    expect(featuredOf(cat, "grove")).toEqual([]);
  });

  it("give a person of theirs half the time a pull is of that person's rarity, and never from the grove", () => {
    const cat = catalogAt(eraOf("nexus"));
    const people = new Set(everyPerson().map(prizeOf));
    expect(
      Object.values(prizesOf(cat, "grove"))
        .flat()
        .filter((prize) => people.has(prize)),
    ).toEqual([]);
    const nexus = featuredOf(cat, "nexus");
    expect(nexus.length).toBe(BANNERS.find((b) => b.id === "nexus")?.featured.length ?? 0);
    expect(nexus.every((f) => people.has(f.prize))).toBe(true);
    const at = NEXUS_OPENS + 60_000;
    let s = player();
    for (let i = 0; i < 40; i++)
      s = { ...done(s, pull("nexus", 10, at), ctx(at, i)).state, history: s.history.concat() };
    const got = Object.entries(s.have);
    const of = (rarity: string, theirs: boolean) =>
      got.reduce((n, [prize, k]) => n + (rarityOf(prize) === rarity && people.has(prize) === theirs ? k : 0), 0);
    const share = of("Sprite", true) / (of("Sprite", true) + of("Sprite", false));
    expect(share).toBeGreaterThan(0.35);
    expect(share).toBeLessThan(0.65);
  });

  it("share one count towards a top prize: it carries from banner to banner pull by pull, and the grove's is untouched", () => {
    for (let seed = 0; seed < 40; seed++) {
      let s = player(counters(30, 4));
      const grove = s.counters.grove;
      // Ten on gaz's banner, ten on Groot Night, one on Penguin Month and one on Up The Tree, in turn.
      const sent: [string, 1 | 10][] = [
        ["banner-1", 10],
        ["groot-night", 10],
        ["penguin-month", 1],
        ["up-the-tree", 1],
      ];
      for (const [i, [pool, n]] of sent.entries()) s = done(s, pull(pool, n), ctx(AT, seed * 10 + i)).state;
      expect(s.history.map((p) => p.pool)).toEqual(sent.flatMap(([pool, n]) => Array.from({ length: n }, () => pool)));
      expect(carried(s.history, 30)).toBe(s.counters.banner.top);
      expect(s.counters.grove).toEqual(grove);
    }
  });

  it("owe a lost 50/50 to whichever banner the next top-tier prize comes from, as that banner's own headliner", () => {
    // gaz's banner at the 80th pull since the last top prize: a top prize, its 50/50 won or lost.
    const lost = Array.from({ length: 200 }, (_, seed) =>
      done(player(counters(79, 3)), pull("banner-1"), ctx(AT, seed)),
    ).find((a) => a.notes[0]?.fifty === "lost");
    if (!lost) throw new Error("no 50/50 lost in 200 seeds");
    expect(lost.notes[0]).toMatchObject({ rarity: "Treant", fifty: "lost", top: 80 });
    expect(lost.state.counters).toEqual({ grove: counters(5, 2), banner: counters(0, 0, true) });
    // A pull from the grove meanwhile owes nothing and pays nothing owed, even a top prize.
    const groveTop = done({ ...lost.state, counters: { ...lost.state.counters, grove: counters(79) } }, pull("grove"));
    expect([groveTop.notes[0]?.rarity, groveTop.state.counters.banner]).toEqual(["Treant", counters(0, 0, true)]);
    // Seventy-nine pulls on, the next top prize on any other banner is that banner's headliner, whatever the dice.
    const owed = { ...lost.state, counters: { ...lost.state.counters, banner: counters(79, 0, true) } };
    for (const pool of ["groot-night", "penguin-month", "up-the-tree"]) {
      for (let seed = 0; seed < 20; seed++) {
        const paid = done(owed, pull(pool), ctx(AT, seed));
        expect(paid.notes[0]).toMatchObject({ prize: headliner(pool), rarity: "Yggdrasil", fifty: "owed", top: 80 });
        expect(paid.state.counters).toEqual({ grove: counters(5, 2), banner: counters(0, 0, false) });
        expect(paid.log).toEqual([{ kind: "pulls_top", data: { prize: headliner(pool), pool, top: 80 } }]);
      }
    }
  });

  it("take 1,000 Leaf a pull, keyed by the pulls before it, name each pull's pool, and give Seeds and awards for what each drew", () => {
    let s = player();
    const keys: unknown[] = [];
    const sent: [string, 1 | 10][] = [
      ["groot-night", 1],
      ["penguin-month", 10],
      ["up-the-tree", 1],
      ["banner-1", 1],
      ["grove", 1],
    ];
    let seeds = 0;
    for (const [pool, n] of sent) {
      const answer = done(s, pull(pool, n));
      keys.push(...(answer.leaf ?? []));
      seeds += answer.notes.reduce((sum, note) => sum + RATES.seeds[RARITIES[note.rarity].tier], 0);
      // Every prize is one of the pool's own.
      const own = new Set(Object.values(prizesOf(catalogAt(eraAt(AT)), pool)).flat());
      expect(answer.notes.every((note) => own.has(note.prize))).toBe(true);
      s = answer.state;
    }
    expect(keys).toEqual([
      { amount: 1000, reason: "Pulls: 1 in groot-night", key: "pull:0", for: "everyone" },
      { amount: 10_000, reason: "Pulls: 10 in penguin-month", key: "pull:1", for: "everyone" },
      { amount: 1000, reason: "Pulls: 1 in up-the-tree", key: "pull:11", for: "everyone" },
      { amount: 1000, reason: "Pulls: 1 in banner-1", key: "pull:12", for: "everyone" },
      { amount: 1000, reason: "Pulls: 1 in grove", key: "pull:13", for: "everyone" },
    ]);
    expect(s.history.map((p) => [p.pool, p.at])).toEqual(
      sent.flatMap(([pool, n]) => Array.from({ length: n }, () => [pool, AT])),
    );
    expect([s.pulls, s.seeds]).toEqual([14, seeds]);
    expect(PULLS.awards?.(s)?.filter((id) => id.startsWith("pull:"))).toEqual(
      Object.keys(s.have).map((prize) => `pull:${prize}`),
    );
  });

  it("refuse a pull on a banner that closed between two commands, and one shown other prizes; nothing is paid", () => {
    const s = player();
    const shut = CLOSES["banner-1"];
    // Shown a millisecond before gaz's banner closed, sent as it closed.
    expect(PULLS.apply(s, pull("banner-1", 10, shut - 1), ctx(shut))).toEqual({ refused: "closed" });
    // The other three were shown the same prizes then and now: a close changes none.
    for (const pool of ["groot-night", "penguin-month", "up-the-tree", "grove"])
      expect([pool, isRefused(PULLS.apply(s, pull(pool, 10, shut - 1), ctx(shut)))]).toEqual([pool, false]);
    // A page that drew the Grove before the three opened shows the grove's prizes of then, and no banner of theirs.
    for (const pool of ["grove", "groot-night", "penguin-month", "up-the-tree"])
      expect([pool, PULLS.apply(s, pull(pool, 10, ALL_OPEN - 1), ctx(AT))]).toEqual([
        pool,
        { refused: "prizes_changed" },
      ]);
    // gaz's banner pays what it opened with, so a page from before shows the same and is pulled.
    expect(isRefused(PULLS.apply(s, pull("banner-1", 1, ALL_OPEN - 1), ctx(AT)))).toBe(false);
  });

  it("let a staff grant give each banner's headliner and its release's figures from the moment they open, and not before", () => {
    for (const prize of [...IDS.slice(1).map(headliner), "figure:peep", "figure:dibs", "figure:unc"]) {
      expect([prize, PULLS.apply(player(), grant(prize), ctx(ALL_OPEN - 1))]).toEqual([
        prize,
        { refused: "not_released" },
      ]);
      expect([prize, isRefused(PULLS.apply(player(), grant(prize), ctx(ALL_OPEN)))]).toEqual([prize, false]);
    }
  });
});

/**
 * Groot Night outside the fight: nothing of it reaches a stall, a first pick, a regular, a carousel,
 * a pull, the exchange or the almanac before its banner opens, and at that moment it reaches each
 * as it suits it; and what the bot and the regulars learn of it. It opens with Penguin Month and Up
 * The Tree (`ALL_OPEN`), and Up The Tree retires Peep, Munch and Clutch as it opens: from the first
 * moment they are in the pulls, the exchange and a run with the member's own figures, and out of
 * everyone's ways. In its own era, which Leaf's clock is never in, they are everyone's.
 */
import { describe, expect, test } from "bun:test";

import { planRoom, SENSIBLE } from "./bot.ts";
import { BANNERS, GROVE } from "./content/banners.ts";
import { available, type Catalog, catalogAt, type Purpose, type Roster } from "./content/catalog.ts";
import { type FigureId, specOf, type TIERS } from "./content/figures.ts";
import { ALL_OPEN, eraAt, eraOf } from "./content/releases.ts";
import { arrange } from "./formation.ts";
import { besideOf } from "./hex.ts";
import { choose, newPiece, startRun } from "./run.ts";
import { sparParty } from "./spar.ts";

const BANNER = BANNERS.find((b) => b.id === "groot-night");
const OPENS = BANNER?.from ?? 0;
const NIGHT = eraOf("groot-night");
const GN: Catalog = catalogAt(NIGHT);
/** Everyone's figures Groot Night brings, and its headliner. */
const EVERYONES: readonly FigureId[] = ["peep", "crab31", "munch", "clutch", "crab8"];
const ALL: Roster = Object.fromEntries([...EVERYONES, "commodore"].map((id) => [id, 0]));

/** The stall with everyone's figures, or the member's own, at a cost; Groot Night's pulls and the grove's at a rarity. */
const fair = (tier: (typeof TIERS)[number]): Purpose => ({
  for: "stall",
  holds: [],
  figures: { pool: "fair" },
  tier,
});
const own = (tier: (typeof TIERS)[number]): Purpose => ({
  for: "stall",
  holds: [],
  figures: { pool: "own", roster: ALL },
  tier,
});
const night = (rarity: "Leafkin" | "Sprite" | "Druid" | "Treant" | "Yggdrasil"): Purpose => ({
  for: "pull",
  pool: "groot-night",
  rarity,
});
const grove = (rarity: "Leafkin" | "Sprite" | "Druid" | "Treant"): Purpose => ({ for: "pull", pool: GROVE, rarity });

describe("Groot Night opens on Leaf's clock", () => {
  const headlined = [...EVERYONES, "commodore"] as const;
  /** Each way, the figures of Groot Night looked for in it, and those of them it has at the moment. */
  const PURPOSES: readonly (readonly [string, Purpose, readonly FigureId[], readonly FigureId[]])[] = [
    // Everyone's ways: Peep, Munch and Clutch are retired by Up The Tree at the same moment.
    ["the stall at 1", fair(1), EVERYONES, []],
    ["the stall at 3", fair(3), EVERYONES, ["crab31"]],
    ["the stall at 4", fair(4), EVERYONES, []],
    ["the stall at 5", fair(5), headlined, ["crab8", "commodore"]],
    ["the first pick", { for: "starter" }, ["peep"], []],
    ["a regular", { for: "regular" }, headlined, ["crab31", "crab8", "commodore"]],
    ["the carousel at 1", { for: "carousel", tier: 1 }, EVERYONES, []],
    ["the carousel at 3", { for: "carousel", tier: 3 }, EVERYONES, ["crab31"]],
    ["the carousel at 4", { for: "carousel", tier: 4 }, EVERYONES, []],
    ["the carousel at 5", { for: "carousel", tier: 5 }, headlined, ["crab8", "commodore"]],
    ["the almanac", { for: "almanac" }, headlined, ["crab31", "crab8", "commodore"]],
    // Whoever pulled them, the pulls and the exchange: every one of them.
    ["the own stall at 1", own(1), headlined, ["peep"]],
    ["the own stall at 3", own(3), headlined, ["crab31", "munch"]],
    ["the own stall at 4", own(4), headlined, ["clutch"]],
    ["the own stall at 5", own(5), headlined, ["crab8", "commodore"]],
    ["the grove's Leafkin", grove("Leafkin"), EVERYONES, ["peep"]],
    ["the grove's Sprite", grove("Sprite"), EVERYONES, ["crab31", "munch"]],
    ["the grove's Druid", grove("Druid"), EVERYONES, ["clutch"]],
    ["the grove's Treant", grove("Treant"), EVERYONES, ["crab8"]],
    ["Groot Night's Leafkin", night("Leafkin"), headlined, ["peep"]],
    ["Groot Night's Sprite", night("Sprite"), headlined, ["crab31", "munch"]],
    ["Groot Night's Druid", night("Druid"), headlined, ["clutch"]],
    ["Groot Night's Treant", night("Treant"), headlined, ["crab8"]],
    ["Groot Night's Yggdrasil", night("Yggdrasil"), headlined, ["commodore"]],
    ["the exchange", { for: "exchange" }, EVERYONES, ["clutch"]],
  ];
  test.each(PURPOSES.map(([name, purpose, among, want]) => [name, purpose, among, want] as const))(
    "%s: none of it a millisecond before, and what suits it at the moment",
    (_name, purpose, among, want) => {
      const [before, at] = [catalogAt(eraAt(OPENS - 1)), catalogAt(eraAt(OPENS))];
      expect(available(before, purpose).filter((id) => among.includes(id))).toEqual([]);
      expect(available(at, purpose).filter((id) => among.includes(id))).toEqual([...want]);
    },
  );
  test("in its own era, as the release brings it, each figure is where it belongs: its cost, its rarity, the exchange for a Druid", () => {
    const sold = (tier: (typeof TIERS)[number]) => available(GN, fair(tier));
    expect([sold(1), sold(3), sold(4), sold(5)].map((list) => list.filter((id) => EVERYONES.includes(id)))).toEqual([
      ["peep"],
      ["crab31", "munch"],
      ["clutch"],
      ["crab8"],
    ]);
    expect(available(GN, { for: "exchange" }).filter((id) => EVERYONES.includes(id))).toEqual(["clutch"]);
    expect(available(GN, night("Yggdrasil"))).toEqual(["commodore"]);
  });
  test("at the moment the Commodore is on everyone's stall beside gaz, Yule and Leetanns, and a regular, until 22 December", () => {
    const at = catalogAt(eraAt(OPENS));
    const heads: FigureId[] = ["banner-1", "commodore", "yule", "leetanns"];
    expect(available(at, fair(5)).filter((id) => heads.includes(id))).toEqual(heads);
    expect(available(at, { for: "regular" })).toContain("commodore");
    expect(BANNER).toMatchObject({ from: ALL_OPEN, until: Date.UTC(2026, 11, 22) });
    const closed = catalogAt(eraAt(Date.UTC(2026, 11, 22)));
    expect(available(closed, fair(5)).filter((id) => heads.includes(id))).toEqual(["yule", "leetanns"]);
  });
});

describe("the bot", () => {
  test("seats Crab #31 touching the two figures with the dearest mana bars", () => {
    const party: FigureId[] = ["crab31", "apothecary", "cindernewt", "kettle", "badger", "crab40"];
    const seats = arrange(
      GN,
      party.map((kind) => ({ kind, health: specOf(GN, kind).hp })),
      false,
    );
    const at = (kind: FigureId) => seats[party.indexOf(kind)] ?? -1;
    // The two dearest: Dose and Crab #40 (90 each) over Toast (80) and Brew (70).
    const touching = besideOf(at("crab31"));
    expect([touching.includes(at("apothecary")), touching.includes(at("crab40"))]).toEqual([true, true]);
    expect(new Set(seats).size).toBe(party.length);
  });
  test("seats the Commodore in the back row with two free seats beside him", () => {
    const party: FigureId[] = ["commodore", "peep", "finch", "heron", "moth", "lanterngnome", "chickaree", "crab12"];
    const seats = arrange(
      GN,
      party.map((kind) => ({ kind, health: specOf(GN, kind).hp })),
      false,
    );
    const seat = seats[0] ?? -1;
    expect(Math.floor(seat / 7)).toBe(3);
    expect(besideOf(seat).filter((s) => !seats.includes(s)).length).toBeGreaterThanOrEqual(2);
  });
  test("fields Crab #8 on top of its chairs, gives a Tin Whistle to the dearest mana bar, and a False Moustache never to one rooted", () => {
    // Seqwawa's bar (115) is dearer than Dose's (90): the whistle is Seqwawa's, and the moustache, which would be by worth, is not.
    const run = startRun(11, { era: NIGHT });
    expect(choose(run, 0).ok).toBe(true);
    run.board = run.board.map(() => null);
    run.bench = run.bench.map(() => null);
    Object.assign(run, { level: 3, acorns: 0, rustles: 0 });
    run.board[3] = newPiece(run, "moth");
    run.board[4] = newPiece(run, "apothecary");
    run.board[17] = newPiece(run, "seqwawa");
    run.bench[0] = newPiece(run, "crab8");
    run.rack = { choruscharm: 1, sneakcharm: 1 };
    planRoom(run, SENSIBLE);
    const on = run.board.flatMap((p) => (p ? [p] : []));
    expect(on.map((p) => p.kind).toSorted()).toEqual(["apothecary", "crab8", "moth", "seqwawa"]);
    const holder = (item: string) => on.find((p) => p.items.some((i) => i === item))?.kind;
    expect(holder("choruscharm")).toBe("seqwawa");
    expect(holder("sneakcharm")).not.toBe("seqwawa");
  });
});

test("a regular fond of Chorus brings Chorus figures, so its title says: never Choruss", () => {
  const titles = Array.from({ length: 400 }, (_, seed) => sparParty(GN, seed + 1, 6, 0).title);
  const chorus = titles.filter((title) => title.includes("Chorus"));
  expect(chorus.length).toBeGreaterThan(0);
  for (const title of chorus) expect(title).toMatch(/^brought \S+ Chorus figures$/);
  expect(titles.filter((title) => title.includes("Choruss"))).toEqual([]);
  // Before Groot Night no regular is fond of it.
  const before = Array.from({ length: 200 }, (_, seed) => sparParty(catalogAt(eraAt(OPENS - 1)), seed + 1, 6, 0).title);
  expect(before.filter((title) => /Chorus|Grooter/.test(title))).toEqual([]);
});

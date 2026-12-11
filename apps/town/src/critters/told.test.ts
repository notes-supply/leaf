import { describe, expect, it } from "bun:test";

import type { CritterView, WalkView } from "@sequoia-leaf/critters";
import { XP_MOST, xpAt } from "@sequoia-leaf/critters/grow.ts";

import {
  asSetOff,
  broughtOf,
  formNo,
  foughtLine,
  jarOpened,
  matchLine,
  offerEnded,
  offerTold,
  paidLine,
  peopleNamed,
  ratingMoved,
  refusedLine,
  since,
  type Someone,
  stretchTold,
  thingTold,
  until,
  xpOf,
} from "./told.ts";

const critter = (n: number, species: string, xp: number): CritterView => ({
  n,
  species,
  form: species,
  level: 1,
  xp,
  toNext: 1,
  moonlit: false,
  met: { at: 0, place: "start", by: "me", n },
});
const walk = (stretches: WalkView["stretches"], setOff: WalkView["setOff"] = []): WalkView => ({
  n: 9,
  place: "cornton-fields",
  from: 0,
  until: 3_600_000,
  minutes: 60,
  sap: 1,
  stretches,
  coins: 20,
  home: { at: 3_600_000, why: "done" },
  setOff,
});
const won = (xp: number, sighting?: number) => ({
  at: 600_000,
  meeting: { wild: [{ species: "coo", level: 4 }], won: true, xp, ...(sighting === undefined ? {} : { sighting }) },
});

describe("what a walk is told as", () => {
  it("tells a stretch in the order it happened: who was met, how it went, what waits, what was found", () => {
    const told = stretchTold({
      at: 1,
      found: "amber",
      meeting: {
        wild: [
          { species: "coo", level: 4 },
          { species: "coo", level: 4 },
          { species: "bandit", level: 4 },
        ],
        won: true,
        xp: 24,
        sighting: 7,
      },
    });
    expect(told.lines).toEqual([
      "Met 2 Coo and 1 Bandit, level 4.",
      "Won. +24 xp each.",
      "A Coo waits to be caught.",
      "Found an amber jar.",
    ]);
  });

  it("says a lost fight by what it cost: a sap, or the walk", () => {
    const lost = { wild: [{ species: "lorn", level: 30 }], won: false, xp: 0 };
    expect(stretchTold({ at: 1, meeting: { ...lost, sap: true } }).lines[1]).toBe(
      "Lost. 1 sap used, the walk went on.",
    );
    expect(stretchTold({ at: 1, meeting: lost }).lines[1]).toBe("Lost. The party came home.");
  });

  it("shows a critter as it set off until its walk is welcomed: its level and form at its xp then", () => {
    const tump = critter(1, "tump", xpAt(14) + 5);
    const out = walk([won(20), won(20)], [{ n: 1, xp: xpAt(14) - 35 }]);
    expect(xpOf(out)).toBe(40);
    expect([asSetOff(tump, out).level, asSetOff(tump, out).form, asSetOff(tump, out).name]).toEqual([13, 1, "Tump"]);
    expect(formNo("tump", 14)).toBe(2);
    const top = critter(2, "tump", XP_MOST);
    expect(asSetOff(top, walk([won(20)], [{ n: 2, xp: XP_MOST }])).level).toBe(40);
  });

  it("counts what a walk brought, and each of the party from how it left to how it is", () => {
    const tump = critter(1, "tump", xpAt(14) + 5);
    const brought = broughtOf(
      walk([won(20, 4), { at: 2, found: "sap", meeting: null }, won(20)], [{ n: 1, xp: xpAt(14) - 35 }]),
      {
        hollow: [tump, critter(2, "coo", 10)],
        party: [1],
      },
    );
    expect([brought.fights, brought.won, brought.xp, brought.coins, brought.sightings]).toEqual([2, 2, 40, 20, 1]);
    expect(brought.found).toEqual([{ item: "sap", count: 1 }]);
    expect(brought.grown.map((g) => [g.n, g.from.name, g.to.name, g.to.level - g.from.level])).toEqual([
      [1, "Tump", "Hummock", 1],
    ]);
  });
});

describe("the jar in hand", () => {
  it("is clay when the sighting changes, and the one chosen while it is the same sighting", () => {
    const amber = { sighting: { n: 7 }, jar: "amber" } as const;
    expect(jarOpened(8, amber)).toBe("clay");
    expect(jarOpened(7, amber)).toBe("amber");
    expect(jarOpened(8, null)).toBe("clay");
  });
});

describe("words", () => {
  it("says a refusal in the rules' own words, and Leaf's own for Coins", async () => {
    expect(await refusedLine("last_critter")).toBe("Somebody has to stay in the hollow.");
    expect(await refusedLine("not_enough_coins")).toBe("Not enough Coins.");
    expect(await refusedLine("nothing the rules know")).toBe("That could not be done just now.");
  });

  it("says how long is left to the minute, rounded up", () => {
    expect(until(60_001, 0)).toBe("2 min");
    expect(until(3_600_000 + 60_000, 0)).toBe("1 h 1 min");
    expect(until(5, 10)).toBe("under 1 min");
  });
});

describe("a match told", () => {
  const met = { id: "b", name: "Birchwood" };
  it("says who won, what the rating moved by, and what it paid", () => {
    expect(matchLine({ result: "win", with: met })).toBe("You won against Birchwood.");
    expect(matchLine({ result: "loss", with: met })).toBe("You lost against Birchwood.");
    expect(matchLine({ result: "draw", with: met })).toBe("A draw against Birchwood.");
    expect(ratingMoved({ was: 1000, now: 1016, theirs: 1000 })).toBe("+16");
    expect(ratingMoved({ was: 1000, now: 986, theirs: 1000 })).toBe("-14");
    expect(paidLine({ kind: "match", xp: 1240 })).toBe("+1,240 xp each");
    expect(paidLine({ kind: "match", xp: 0 })).toBe("No xp. 10 matches a day pay xp.");
    expect(paidLine({ kind: "spar", xp: 0 })).toBe("A spar. No rating, no xp.");
    expect(foughtLine(30, true)).toBe("Every critter fought at level 30.");
  });

  it("finds whom to spar with by a name typed, those in town first", () => {
    const all: Someone[] = [
      { id: "1", name: "Rowan", where: "lately", rating: null },
      { id: "2", name: "Birchwood", where: "board", rating: 1040 },
      { id: "3", name: "Sedge", where: "town", rating: null },
      { id: "4", name: "Ash", where: "town", rating: 990 },
    ];
    expect(peopleNamed(all, "").map((p) => p.name)).toEqual(["Ash", "Sedge", "Birchwood", "Rowan"]);
    expect(peopleNamed(all, " bIrch ").map((p) => p.id)).toEqual(["2"]);
    expect(peopleNamed(all, "nobody")).toEqual([]);
  });
});

describe("a trade told", () => {
  it("says an offer's things in a row, a moonlit critter as one, and nothing as nothing", () => {
    const told = [
      thingTold({ kind: "critter", name: "Windhover", level: 33, moonlit: true }),
      thingTold({ kind: "critter", name: "Biscuit", level: 9, moonlit: false }),
      thingTold({ kind: "item", item: "glass", count: 2 }),
    ];
    expect(told).toEqual(["Windhover (level 33, moonlit)", "Biscuit (level 9)", "2 glass jars"]);
    expect(offerTold(told)).toBe("Windhover (level 33, moonlit), Biscuit (level 9) and 2 glass jars");
    expect(thingTold({ kind: "item", item: "amber", count: 1 })).toBe("1 amber jar");
    expect(thingTold({ kind: "item", item: "sap", count: 3 })).toBe("3 sap");
    expect(offerTold([])).toBe("nothing");
  });

  it("says how an offer ended to each of its two players, a void one with whose thing was gone", () => {
    expect(offerEnded({ status: "declined", void: null }, true)).toBe("They declined it.");
    expect(offerEnded({ status: "declined", void: null }, false)).toBe("You declined it.");
    expect(offerEnded({ status: "withdrawn", void: null }, false)).toBe("They withdrew it.");
    expect(offerEnded({ status: "expired", void: null }, true)).toBe("It ran out with no answer.");
    const gone = { status: "void", void: { code: "walking", by: "maker" } } as const;
    expect(offerEnded(gone, true)).toBe("Void. That critter is out on a walk.");
    expect(offerEnded(gone, false)).toBe("Void. That critter of theirs is out on a walk.");
  });

  it("says how long ago, to the minute", () => {
    expect(since(1_000_000, 1_000_000 + 59_000)).toBe("Just now");
    expect(since(1_000_000, 1_000_000 + 12 * 60_000)).toBe("12 min ago");
  });
});

import { describe, expect, test } from "bun:test";

import type { Ctx } from "@sequoia-leaf/core";

import { type Command, readKept, type Why } from "./game.ts";
import { xpAt } from "./grow.ts";
import { setupOf, xpOf } from "./match.ts";
import { NUMBERS } from "./numbers.ts";
import type { KeptParty, Match, State } from "./shapes.ts";
import { atLevel, ctxAt, did, FIXTURES, GAME, MINUTE, refusal, started, T0, withCritter, withXp } from "./testkit.ts";
import { kitOf } from "./walk.ts";

const DAY = 24 * 60 * MINUTE;
const ME = "0a0a0a0a-0000-4000-8000-000000000001";
const ROWAN = "0b0b0b0b-0000-4000-8000-000000000002";
const SEDGE = "0c0c0c0c-0000-4000-8000-000000000003";

/** A fern, a puff and a digger at a level, all three in the party. */
const trio = (level: number): State =>
  atLevel(
    did(withCritter(withCritter(started(), 2, "puff"), 3, "digger"), { do: "party", ns: [1, 2, 3] }).state,
    level,
  );

/** What Leaf keeps of a player's party once they do a command. */
const keptBy = (s: State, ctx = ctxAt(T0)): KeptParty => {
  const kept = did(s, { do: "party", ns: s.party }, ctx).state.battles.kept;
  if (kept === null) throw new Error("nothing kept");
  return kept;
};

/** A ctx as Leaf hands a match: the party it met, kept by `player`. */
const meeting = (data: unknown, player = ROWAN, now = T0, seed = 7): Ctx => ({
  ...ctxAt(now, seed),
  met: { player, name: player === ROWAN ? "Rowan" : "Sedge", data, of: 1 },
});

const MATCH: Command = { do: "match" };
const fought = (s: State, ctx: Ctx, c: Command = MATCH): { state: State; match: Match } => {
  const { state, notes } = did(s, c, ctx);
  const note = notes.find((n) => n.t === "matched");
  if (note?.t !== "matched") throw new Error("no match");
  return { state, match: note.match };
};

const WEAK = keptBy(trio(5));
const EVEN = keptBy(trio(20));
/** Six critters of the trio's three species, all in the party. */
const SIX = keptBy(
  did(withCritter(withCritter(withCritter(trio(20), 4, "fern"), 5, "puff"), 6, "digger"), {
    do: "party",
    ns: [1, 2, 3, 4, 5, 6],
  }).state,
);
/** The first dice on which a trio's match with `EVEN` comes out as `result`: every fight is level, so any trio's. */
const seedFor = (result: Match["result"]): number => {
  for (let seed = 1; seed < 200; seed++)
    if (fought(trio(20), meeting(EVEN, ROWAN, T0, seed)).match.result === result) return seed;
  throw new Error(`no ${result} in 200 dice`);
};
const WIN = seedFor("win");
const LOSS = seedFor("loss");

describe("keeping a party for others to meet", () => {
  test("a party is kept once it has 3, under its size and its owner, and kept anew only when it changes or grows", () => {
    const two = did(withCritter(withCritter(started(), 2, "puff"), 3, "digger"), { do: "party", ns: [1, 2] });
    expect(two.keep).toBeUndefined();
    const named = did(two.state, { do: "name", n: 1, name: "Sprout" }).state;

    const three = did(named, { do: "party", ns: [1, 2, 3] }, ctxAt(T0));
    const level = NUMBERS.starterLevel;
    const party = [
      { species: "fern", form: "Fern", level, moonlit: false },
      { species: "puff", form: "Puff", level, moonlit: false },
      { species: "digger", form: "Digger", level, moonlit: false },
    ];
    const data = { party, rating: NUMBERS.match.rating.start };
    expect(three.keep).toEqual([
      { slot: "size:3", data },
      { slot: "of:mossback", data },
    ]);
    expect(JSON.stringify(three.keep)).not.toContain("Sprout");

    expect(did(three.state, { do: "buy", item: "sap", count: 1 }).keep).toBeUndefined();
    expect(did(three.state, { do: "name", n: 2, name: "Puffball" }).keep).toBeUndefined();
    const reordered = did(three.state, { do: "party", ns: [3, 2, 1] });
    expect(reordered.keep?.[0]?.data).toEqual({ ...data, party: party.toReversed() });

    // A walk's wins take every critter past a level: the next command keeps the party as it grew.
    const nearly = withXp(three.state, xpAt(5) - 1);
    const walked = did(nearly, { do: "walk", place: "guild-lanes", minutes: 60, sap: 0 }).state;
    const home = did(walked, { do: "home" }, ctxAt(T0 + 60 * MINUTE));
    expect(readKept(home.keep?.[0]?.data)?.party.every((c) => c.level >= 5)).toBe(true);
  });

  test("a match is met in the party's own size, never with whom it met last; a spar with the player it names", () => {
    const mine = trio(20);
    expect(GAME.meets(mine, MATCH)).toEqual({ slot: "size:3", avoid: [] });
    expect(GAME.meets(atLevel(mine, 40), MATCH)).toEqual({ slot: "size:3", avoid: [] });
    const four = did(withCritter(mine, 4), { do: "party", ns: [1, 2, 3, 4] }).state;
    expect(GAME.meets(four, MATCH)?.slot).toBe("size:4");
    expect(GAME.meets(mine, { do: "spar", with: ROWAN.toUpperCase().replaceAll("-", "") })).toEqual({
      slot: `of:${ROWAN}`,
      avoid: [],
    });
    const once = fought(mine, meeting(EVEN, ROWAN)).state;
    expect(GAME.meets(once, MATCH)?.avoid).toEqual([ROWAN]);
    const spar = fought(once, meeting(EVEN, SEDGE), { do: "spar", with: SEDGE }).state;
    expect(GAME.meets(spar, MATCH)?.avoid).toEqual([ROWAN]);
    expect(GAME.meets(fought(spar, meeting(EVEN, SEDGE)).state, MATCH)?.avoid).toEqual([SEDGE]);

    expect(GAME.meets(started(), MATCH)).toBeNull();
    expect(GAME.meets(mine, { do: "spar", with: "rowan" })).toBeNull();
    expect(GAME.meets(did(mine, { do: "walk", place: "guild-lanes", minutes: 60, sap: 0 }).state, MATCH)).toBeNull();
  });
});

describe("a match", () => {
  test("won: the rating rises, the party gets a won walk fight's xp, and it leaves both parties and its dice", () => {
    const mine = trio(40);
    const answer = did(mine, MATCH, meeting(EVEN, ROWAN, T0, WIN));
    const { state, match } = fought(mine, meeting(EVEN, ROWAN, T0, WIN));
    expect(answer.coins).toBeUndefined();
    expect(answer.leaf).toBeUndefined();
    expect(match).toMatchObject({ kind: "match", with: { id: ROWAN, name: "Rowan" }, result: "win", at: T0 });
    expect(match.ours.map((c) => [c.species, c.form, c.level])).toEqual([
      ["fern", "Old Bracken", 40],
      ["puff", "Puff", 40],
      ["digger", "Delver", 40],
    ]);
    expect(match.theirs).toEqual(EVEN.party);
    expect(match.level).toBe(NUMBERS.match.level);
    expect(match.rating?.was).toBe(1000);
    expect(match.rating?.now).toBeGreaterThan(1000);
    expect(state.battles).toMatchObject({ rating: match.rating?.now, won: 1, lost: 0, last: ROWAN });
    expect(match.xp).toBe(xpOf(match.ours, "win"));
    expect(state.hollow.map((c) => c.xp)).toEqual(mine.hollow.map((c) => Math.min(xpAt(40), c.xp + match.xp)));
    expect(GAME.view(state, ctxAt(T0)).battles.matches).toEqual([match]);
  });

  test("lost: the rating falls, and the party gets half a win's xp; nothing else is lost", () => {
    const mine = trio(5);
    const { state, match } = fought(mine, meeting(EVEN, ROWAN, T0, LOSS));
    expect(match.result).toBe("loss");
    expect(match.rating?.now).toBeLessThan(1000);
    expect(state.battles).toMatchObject({ won: 0, lost: 1 });
    expect(match.xp).toBe(Math.floor(xpOf(match.ours, "win") / 2));
    expect(match.xp).toBeGreaterThan(0);
    expect(state.hollow.map((c) => c.xp)).toEqual(mine.hollow.map((c) => c.xp + match.xp));
    expect(state.bag).toEqual(mine.bag);
  });

  test("the rating moves by Elo: 16 for an even match, more for an upset, less for the expected", () => {
    const mine = trio(20);
    const win = (theirs: number) => fought(mine, meeting({ ...EVEN, rating: theirs }, ROWAN, T0, WIN)).match.rating;
    expect(win(1000)).toEqual({ was: 1000, now: 1016, theirs: 1000 });
    expect(win(1400)?.now).toBe(1000 + 29);
    expect(win(600)?.now).toBe(1000 + 3);
    const loss = (theirs: number) =>
      fought(mine, meeting({ ...EVEN, rating: theirs }, ROWAN, T0, LOSS)).match.rating?.now;
    expect(loss(600)).toBe(1000 - 29);
    expect(loss(1400)).toBe(1000 - 3);
  });

  test("pays xp for the first 10 rated matches of a day and none after, and counts again the next day", () => {
    let s = trio(20);
    const xps: number[] = [];
    const moved: number[] = [];
    const left: number[] = [];
    for (let i = 0; i < 12; i++) {
      const done = fought(s, meeting(EVEN, i % 2 ? ROWAN : SEDGE, T0 + i * MINUTE, i));
      s = done.state;
      xps.push(done.match.xp);
      moved.push((done.match.rating?.now ?? 0) - (done.match.rating?.was ?? 0));
      left.push(GAME.view(s, ctxAt(T0 + i * MINUTE)).battles.paid.left);
    }
    expect(xps.map((xp) => xp > 0)).toEqual([...Array<boolean>(10).fill(true), false, false]);
    expect(moved.every((m) => m !== 0)).toBe(true);
    expect(left).toEqual([9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0, 0]);
    expect(s.battles.won + s.battles.lost + s.battles.drawn).toBe(12);

    const tomorrow = T0 + DAY;
    expect(GAME.view(s, ctxAt(tomorrow)).battles.paid).toEqual({ left: 10, most: 10 });
    expect(fought(s, meeting(EVEN, ROWAN, tomorrow)).match.xp).toBeGreaterThan(0);
  });

  test("a spar with a named player's party of any size moves no rating and pays no xp: it only adds to the list", () => {
    const mine = did(trio(40), { do: "buy", item: "sap", count: 1 }).state;
    const { state, match } = fought(mine, meeting(SIX, SEDGE), { do: "spar", with: SEDGE });
    expect(match).toMatchObject({ kind: "spar", with: { id: SEDGE }, rating: null, xp: 0 });
    expect([match.ours.length, match.theirs.length]).toEqual([3, 6]);
    expect(state).toEqual({ ...mine, battles: { ...mine.battles, matches: [match] } });
    expect(did(mine, { do: "spar", with: SEDGE }, meeting(SIX, SEDGE)).keep).toBeUndefined();
    expect(GAME.standing(state).score).toBe(0);
  });

  test("the standing is the rating once a rated match is played, so the board shows it", () => {
    const mine = trio(40);
    expect(GAME.standing(mine)).toEqual({ score: 0, also: { won: 0, lost: 0, drawn: 0 } });
    const after = fought(mine, meeting(WEAK, ROWAN, T0, WIN)).state;
    expect(GAME.standing(after)).toEqual({ score: after.battles.rating, also: { won: 1, lost: 0, drawn: 0 } });
  });

  test("a match kept leaves no nickname, and is fought again the same from what it left", () => {
    const named = did(trio(20), { do: "name", n: 1, name: "Sprout" }).state;
    const answer = did(named, MATCH, meeting(EVEN, ROWAN, T0, 99));
    expect(answer.keep).toHaveLength(2);
    expect(JSON.stringify([answer.keep, answer.notes, answer.state.battles])).not.toContain("Sprout");
    const { match } = fought(named, meeting(EVEN, ROWAN, T0, 99));
    expect(kitOf(FIXTURES).fights.fight(setupOf(kitOf(FIXTURES), match)).result).toBe(match.result);
  });

  test("the other player's state is only read: what they kept, and their state, are as they were", () => {
    const asRowan = { ...ctxAt(T0), player: { id: ROWAN, guest: false } };
    const rowan = did(trio(5), { do: "buy", item: "sap", count: 1 }, asRowan).state;
    const theirs = rowan.battles.kept;
    const text = GAME.encode(rowan);
    const kept = JSON.stringify(theirs);
    fought(trio(40), meeting(theirs));
    fought(trio(40), meeting(theirs, ROWAN), { do: "spar", with: ROWAN });
    expect(GAME.encode(rowan)).toBe(text);
    expect(JSON.stringify(theirs)).toBe(kept);
  });

  test("is fought level: a party at level 5 and one at level 35 of the same species come out even", () => {
    const low = trio(5);
    const high = trio(35);
    const results = Array.from({ length: 200 }, (_, seed) => {
      const met = meeting(keptBy(high), ROWAN, T0, seed);
      const { match } = fought(low, met);
      expect(match.ours.map((c) => c.level)).toEqual([5, 5, 5]);
      expect(match.theirs.map((c) => c.level)).toEqual([35, 35, 35]);
      expect(fought(high, met).match.result).toBe(match.result);
      return match.result === "win" ? 1 : match.result === "draw" ? 0.5 : 0;
    });
    const share = results.reduce<number>((sum, r) => sum + r, 0) / results.length;
    expect(share).toBeGreaterThan(0.4);
    expect(share).toBeLessThan(0.6);
  });

  test("the view keeps the latest 10, newest last", () => {
    let s = trio(20);
    for (let i = 0; i < 12; i++) s = fought(s, meeting(EVEN, i % 2 ? ROWAN : SEDGE, T0 + i * MINUTE, i)).state;
    const shown = GAME.view(s, ctxAt(T0 + DAY)).battles.matches;
    expect(shown.map((m) => m.at)).toEqual(Array.from({ length: 10 }, (_, i) => T0 + (i + 2) * MINUTE));
  });
});

describe("refusals", () => {
  test("each refusal is one of the closed set, in plain words", () => {
    const mine = trio(20);
    const two = did(mine, { do: "party", ns: [1, 2] }).state;
    const out = did(mine, { do: "walk", place: "guild-lanes", minutes: 60, sap: 0 }).state;
    const asMe = { ...meeting(EVEN), player: { id: ME, guest: false } };
    const cases: [State, Command, Ctx, Why][] = [
      [two, MATCH, meeting(EVEN), "small_party"],
      [two, { do: "spar", with: ROWAN }, meeting(EVEN), "small_party"],
      [out, MATCH, meeting(EVEN), "walking"],
      [mine, MATCH, ctxAt(T0), "nobody_to_meet"],
      [mine, MATCH, meeting({ party: [], rating: 1000 }), "nobody_to_meet"],
      [mine, { do: "spar", with: "rowan" }, meeting(EVEN), "no_such_player"],
      [mine, { do: "spar", with: ROWAN }, ctxAt(T0), "no_party_kept"],
      [mine, { do: "spar", with: ROWAN }, meeting(EVEN, SEDGE), "no_party_kept"],
      [mine, { do: "spar", with: ME }, asMe, "yourself"],
    ];
    for (const [s, c, ctx, why] of cases) expect([c, refusal(s, c, ctx)]).toEqual([c, why]);
    expect(refusal(GAME.create(ctxAt(T0)), MATCH, meeting(EVEN))).toBe("not_started");
    expect(GAME.command({ do: "spar", with: "" })).toBeNull();
    expect(GAME.command({ do: "spar" })).toBeNull();
    expect(GAME.command({ do: "match", id: "c1" })).toEqual(MATCH);
  });

  test("a refused match keeps nothing and changes nothing", () => {
    expect(GAME.apply(trio(20), MATCH, ctxAt(T0))).toEqual({ refused: "nobody_to_meet" });
  });
});

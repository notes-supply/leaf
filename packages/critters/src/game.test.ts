import { describe, expect, test } from "bun:test";

import { isRefused } from "@sequoia-leaf/core";

import { type Command, REFUSALS } from "./game.ts";
import { xpAt } from "./grow.ts";
import { NUMBERS } from "./numbers.ts";
import type { Sighting, State } from "./shapes.ts";
import { advanced, atLevel, ctxAt, did, GAME, MINUTE, refusal, started, T0, withCritter, withXp } from "./testkit.ts";

const HOUR = 60 * MINUTE;
const walkOf = (s: State) => {
  if (s.walk === null) throw new Error("no walk");
  return s.walk;
};
const meetings = (s: State) => walkOf(s).stretches.flatMap((x) => (x.meeting ? [x.meeting] : []));
const send = (s: State, place: string, minutes: number, sap = 0, seed = 7): State =>
  did(s, { do: "walk", place, minutes, sap }, ctxAt(T0, seed)).state;
const view = (s: State, now = T0) => GAME.view(s, ctxAt(now));

describe("starting", () => {
  test("a new player picks one of three starters, which comes at the starter level and makes up the party", () => {
    const fresh = GAME.create(ctxAt(T0));
    expect(view(fresh).starters).toEqual(["fern", "puff", "digger"]);
    expect(refusal(fresh, { do: "walk", place: "guild-lanes", minutes: 15, sap: 0 })).toBe("not_started");
    const { state, notes } = did(fresh, { do: "start", species: "puff" });
    expect(view(state).hollow).toMatchObject([{ n: 1, species: "puff", form: "Puff", level: NUMBERS.starterLevel }]);
    expect(state.party).toEqual([1]);
    expect(state.caught).toEqual(["puff"]);
    expect(view(state).starters).toEqual([]);
    expect(notes).toMatchObject([{ t: "started", critter: { n: 1, species: "puff" } }]);
    expect(refusal(state, { do: "start", species: "fern" })).toBe("started");
    expect(refusal(fresh, { do: "start", species: "mossling" })).toBe("not_a_starter");
  });
});

describe("a walk", () => {
  test("meets a wild critter about every ten minutes, and a party far above the place wins every fight", () => {
    const out = send(atLevel(started(), 40), "guild-lanes", 60);
    const back = advanced(out, T0 + HOUR);
    const walk = walkOf(back);
    expect(walk.stretches.map((x) => Math.floor((x.at - T0) / (10 * MINUTE)))).toEqual([0, 1, 2, 3, 4, 5]);
    expect(meetings(back).every((m) => m.won && m.xp > 0)).toBe(true);
    expect(back.sightings).toHaveLength(6);
    expect(back.sightings.every((x) => x.level === 1 && ["fern", "puff"].includes(x.species))).toBe(true);
    expect(walk.coins).toBe(6 * NUMBERS.walk.coinsPerWin);
    expect(walk.home).toEqual({ at: T0 + HOUR, why: "done" });
    expect(advanced(back, T0 + 9 * HOUR).walk).toEqual(walk);
  });

  test("a party far below the place loses, and with no sap it comes home where it lost", () => {
    const out = send(started(), "birchley-deepwood", 480);
    const back = advanced(out, T0 + 8 * HOUR);
    const walk = walkOf(back);
    expect(walk.stretches).toHaveLength(1);
    expect(meetings(back)).toMatchObject([{ won: false, xp: 0 }]);
    expect(walk.home).toEqual({ at: walk.stretches[0]?.at ?? 0, why: "beaten" });
    expect(back.sightings).toEqual([]);
    expect(back.hollow).toEqual(out.hollow);
  });

  test("sap carries a lost walk on, a sap a loss, and what is not used comes back to the bag", () => {
    const out = send(started(), "birchley-deepwood", 480, 2);
    expect(out.bag.sap).toBe(NUMBERS.start.sap - 2);
    const back = advanced(out, T0 + 8 * HOUR);
    expect(meetings(back).map((m) => m.sap === true)).toEqual([true, true, false]);
    expect(walkOf(back).home?.why).toBe("beaten");
    expect(did(back, { do: "home" }, ctxAt(T0 + 8 * HOUR)).state.bag.sap).toBe(NUMBERS.start.sap - 2);

    const won = advanced(send(atLevel(started(), 40), "guild-lanes", 60, 3), T0 + HOUR);
    expect(did(won, { do: "home" }, ctxAt(T0 + HOUR)).state.bag.sap).toBe(NUMBERS.start.sap);
  });

  test("leaves at most 12 sightings waiting, and fights won past that still pay their xp", () => {
    const back = advanced(send(atLevel(started(), 30), "guild-lanes", 480), T0 + 8 * HOUR);
    const met = meetings(back);
    expect(met.length).toBeGreaterThan(40);
    expect(met.every((m) => m.won)).toBe(true);
    expect(back.sightings).toHaveLength(NUMBERS.sightings);
    expect(met.filter((m) => m.sighting !== undefined)).toHaveLength(NUMBERS.sightings);
    const past = met.slice(NUMBERS.sightings);
    expect(past.every((m) => m.sighting === undefined && m.xp > 0)).toBe(true);
    expect(back.hollow[0]?.xp).toBe(xpAt(30) + met.reduce((sum, m) => sum + m.xp, 0));
  });

  test("called home early keeps what happened, pays the Coins its wins brought, and is let go", () => {
    const out = send(atLevel(started(), 40), "guild-lanes", 240);
    const at = T0 + 65 * MINUTE;
    const { state, notes, coins } = did(advanced(out, at), { do: "home" }, ctxAt(at));
    const [note] = notes;
    if (note?.t !== "home") throw new Error("no home note");
    expect(note.walk.home).toEqual({ at, why: "called" });
    expect(note.walk.stretches.every((x) => x.at <= at)).toBe(true);
    expect(note.walk.stretches.length).toBeGreaterThanOrEqual(6);
    expect(state.walk).toBeNull();
    expect(state.sightings).toHaveLength(note.walk.stretches.length);
    expect(state.hollow[0]?.xp).toBeGreaterThan(xpAt(40) - 1);
    expect(coins).toEqual([
      {
        amount: note.walk.stretches.length * NUMBERS.walk.coinsPerWin,
        reason: "Critters: what a walk brought home",
        key: `walk:${note.walk.n}`,
      },
    ]);
    expect(advanced(state, T0 + 5 * HOUR).sightings).toEqual(state.sightings);
    expect(refusal(state, { do: "home" })).toBe("not_walking");
  });

  test("worked out twice comes to the same state as worked out once, however the clock is stepped", () => {
    const out = send(atLevel(started("digger"), 16), "saltby-shore", 480, 3, 32);
    const tight = { ...out, bag: { ...out.bag, clay: 0 } };
    const once = advanced(tight, T0 + 8 * HOUR);
    expect(meetings(once).some((m) => m.won) && meetings(once).some((m) => !m.won)).toBe(true);
    const steps = [7 * MINUTE, 33 * MINUTE + 17, 2 * HOUR + 1];
    for (const step of steps) {
      let s = tight;
      for (let now = T0; now < T0 + 8 * HOUR; now += step) s = advanced(s, now);
      expect(GAME.encode(advanced(s, T0 + 8 * HOUR))).toBe(GAME.encode(once));
    }
    expect(GAME.encode(advanced(once, T0 + 8 * HOUR))).toBe(GAME.encode(once));
  });

  test("one may not change the party or set off again while it is out; once it is home, setting off welcomes it", () => {
    const two = withCritter(started(), 2);
    const out = send(atLevel(two, 40), "guild-lanes", 15);
    expect(refusal(out, { do: "party", ns: [2] })).toBe("walking");
    expect(refusal(out, { do: "walk", place: "guild-lanes", minutes: 15, sap: 0 })).toBe("walking");
    expect(refusal(out, { do: "free", n: 1 })).toBe("walking");
    const later = ctxAt(T0 + HOUR, 9);
    const again = did(out, { do: "walk", place: "cornton-fields", minutes: 60, sap: 0 }, later);
    expect(again.notes.map((n) => n.t)).toEqual(["home", "set_off"]);
    expect(again.coins?.[0]?.key).toBe(`walk:${walkOf(out).n}`);
    expect(walkOf(again.state)).toMatchObject({ place: "cornton-fields", from: T0 + HOUR, stretches: [], home: null });
    expect(refusal(started(), { do: "walk", place: "the-moon", minutes: 15, sap: 0 })).toBe("no_such_place");
    expect(refusal(started(), { do: "walk", place: "guild-lanes", minutes: 15, sap: 4 })).toBe("not_enough_sap");
    expect(GAME.command({ do: "walk", place: "guild-lanes", minutes: 30, sap: 0 })).toBeNull();
  });
});

// A state waiting on one sighting of a species, with jars and honey enough for any throw.
const waiting = (species: string, x: Partial<Sighting> = {}): State => ({
  ...started(),
  bag: { clay: 999, glass: 999, amber: 999, sap: 0, honey: 999 },
  sightings: [{ n: 50, species, moonlit: false, level: 5, at: T0, place: "guild-lanes", throws: 0, ...x }],
});
const toss = (s: State, jar: "clay" | "glass" | "amber", seed: number, honey = false) =>
  GAME.apply(s, { do: "throw", sighting: 50, jar, honey }, ctxAt(T0, seed));
const catches = (s: State, seed: number, jar: "clay" | "glass" | "amber" = "clay", honey = false): boolean => {
  const a = toss(s, jar, seed, honey);
  return !isRefused(a) && a.notes[0]?.t === "caught";
};

describe("catching", () => {
  test.each<[string, "clay" | "glass" | "amber", boolean, number]>([
    ["puff", "clay", false, 0.25],
    ["puff", "glass", false, 0.375],
    ["puff", "amber", false, 0.625],
    ["puff", "clay", true, 0.4],
    ["fern", "clay", false, 0.7],
    ["digger", "amber", true, 0.45],
  ])(
    "a %s in a %s jar (honey %p) is caught at its odds, over 2,000 throws of Leaf's dice",
    (species, jar, honey, odds) => {
      const s = waiting(species);
      expect(view(s).sightings[0]?.odds[jar][honey ? "honey" : "plain"]).toBeCloseTo(odds, 6);
      let caught = 0;
      for (let seed = 1; seed <= 2000; seed++) if (catches(s, seed, jar, honey)) caught++;
      expect(Math.abs(caught / 2000 - odds)).toBeLessThan(0.03);
    },
  );

  test("a catch is a critter of the sighting's species, level and colouring, met by the catcher under their number", () => {
    const s = waiting("puff", { moonlit: true, level: 12 });
    const seed = Array.from({ length: 200 }, (_, i) => i + 1).find((i) => catches(s, i)) ?? 0;
    const { state } = did(s, { do: "throw", sighting: 50, jar: "clay", honey: false }, ctxAt(T0 + MINUTE, seed));
    const critter = view(state).hollow.find((c) => c.n === 50);
    expect(critter).toMatchObject({
      species: "puff",
      level: 12,
      moonlit: true,
      met: { at: T0 + MINUTE, by: "mossback", n: 50 },
    });
    expect(state.sightings).toEqual([]);
    expect(state.bag.clay).toBe(998);
  });

  test("each throw slipped raises the odds for that species by 5 points, and a catch clears them", () => {
    const one = waiting("digger");
    const [first] = one.sightings;
    if (!first) throw new Error("no sighting");
    const s = { ...one, sightings: [first, { ...first, n: 51 }] };
    const miss = Array.from({ length: 400 }, (_, i) => i + 1).find((i) => !catches(s, i));
    const missed = did(s, { do: "throw", sighting: 50, jar: "clay", honey: false }, ctxAt(T0, miss));
    expect(missed.notes).toEqual([{ t: "slipped", sighting: 50, throwsLeft: 2 }]);
    const odds = view(missed.state).sightings.map((x) => x.odds.clay.plain);
    expect(odds).toEqual([0.17, 0.17]);
    const hit = Array.from({ length: 400 }, (_, i) => i + 1).find((i) => {
      const a = GAME.apply(missed.state, { do: "throw", sighting: 51, jar: "clay", honey: false }, ctxAt(T0, i));
      return !isRefused(a) && a.notes[0]?.t === "caught";
    });
    const caught = did(missed.state, { do: "throw", sighting: 51, jar: "clay", honey: false }, ctxAt(T0, hit));
    expect(caught.state.slipped).toEqual({});
    expect(view(caught.state).sightings[0]?.odds.clay.plain).toBeCloseTo(0.12, 6);
  });

  test("a sighting takes three throws, then slips away", () => {
    let s = waiting("digger");
    const left: number[] = [];
    for (let seed = 1; s.sightings.length > 0; seed++) {
      const a = toss(s, "clay", seed);
      if (isRefused(a) || a.notes[0]?.t !== "slipped") continue;
      left.push(a.notes[0].throwsLeft);
      s = a.state;
    }
    expect(left).toEqual([2, 1, 0]);
    expect(s.slipped).toEqual({ digger: 3 });
    expect(refusal(s, { do: "throw", sighting: 50, jar: "clay", honey: false })).toBe("no_such_sighting");
  });

  test("a throw needs a jar of its kind and honey if it uses it, and a hollow with room", () => {
    const s = waiting("puff");
    expect(
      refusal({ ...s, bag: { ...s.bag, glass: 0 } }, { do: "throw", sighting: 50, jar: "glass", honey: false }),
    ).toBe("no_jar");
    expect(
      refusal({ ...s, bag: { ...s.bag, honey: 0 } }, { do: "throw", sighting: 50, jar: "clay", honey: true }),
    ).toBe("no_honey");
    let full = s;
    for (let n = 2; full.hollow.length < NUMBERS.hollow; n++) full = withCritter(full, n);
    expect(refusal(full, { do: "throw", sighting: 50, jar: "clay", honey: false })).toBe("hollow_full");
    const left = did(s, { do: "leave", sighting: 50 });
    expect(left.state.sightings).toEqual([]);
    expect(refusal(left.state, { do: "leave", sighting: 50 })).toBe("no_such_sighting");
  });

  test("about one sighting in 256 is moonlit", () => {
    let lit = 0;
    let all = 0;
    const strong = atLevel(started(), 40);
    for (let seed = 1; seed <= 600; seed++) {
      const back = advanced(send(strong, "guild-lanes", 60, 0, seed), T0 + HOUR);
      all += back.sightings.length;
      lit += back.sightings.filter((x) => x.moonlit).length;
    }
    expect(all).toBe(3600);
    expect(lit).toBeGreaterThan(5);
    expect(lit).toBeLessThan(28);
  });
});

describe("growing", () => {
  test("a critter levels on the one curve, changes form at the levels its forms name, and stops at 40", () => {
    const ladder = Array.from({ length: NUMBERS.levels.most }, (_, i) => xpAt(i + 1));
    expect(ladder[0]).toBe(0);
    expect(ladder.every((xp, i) => i === 0 || xp > (ladder[i - 1] ?? 0))).toBe(true);
    const s = withXp(started(), xpAt(16) - 1);
    expect(view(s).hollow[0]).toMatchObject({ level: 15, form: "Fern", toNext: 1 });
    const back = advanced(send(s, "guild-lanes", 15), T0 + 15 * MINUTE);
    expect(view(back).hollow[0]).toMatchObject({ level: 16, form: "Bracken" });
    const top = advanced(send(atLevel(started(), 40), "guild-lanes", 60), T0 + HOUR);
    expect(view(top).hollow[0]).toMatchObject({ level: 40, form: "Old Bracken", xp: xpAt(40), toNext: null });
  });

  test("xp of a fight won is shared evenly by the party", () => {
    const one = started();
    const two = atLevel({ ...withCritter(one, 2, "puff"), party: [1, 2] }, 40);
    const back = advanced(send(two, "guild-lanes", 15), T0 + 15 * MINUTE);
    const [first] = meetings(back);
    const total = NUMBERS.levels.perFoeLevel * (first?.wild.length ?? 0);
    expect(first?.xp).toBe(Math.floor(total / 2));
  });
});

describe("the bag", () => {
  test("clay jars come back one every 20 minutes up to 24, and never take away jars past it", () => {
    const s = GAME.create(ctxAt(T0));
    expect(s.bag.clay).toBe(10);
    expect(advanced(s, T0 + 20 * MINUTE - 1).bag.clay).toBe(10);
    expect(advanced(s, T0 + 20 * MINUTE).bag.clay).toBe(11);
    expect(advanced(s, T0 + 14 * 20 * MINUTE).bag.clay).toBe(24);
    expect(advanced(s, T0 + 30 * HOUR).bag.clay).toBe(24);
    expect(view(advanced(s, T0 + 30 * HOUR), T0 + 30 * HOUR).clay.next).toBeNull();
    expect(advanced({ ...s, bag: { ...s.bag, clay: 30 } }, T0 + 30 * HOUR).bag.clay).toBe(30);
  });

  test("glass, amber, sap and honey are bought with Coins, each purchase its own; clay is never sold", () => {
    const s = GAME.create(ctxAt(T0));
    const first = did(s, { do: "buy", item: "glass", count: 2 });
    expect(first.coins).toEqual([{ amount: -300, reason: "Critters: 2 glass", key: `buy:${s.next}` }]);
    expect(first.state.bag.glass).toBe(2);
    const second = did(first.state, { do: "buy", item: "amber", count: 1 });
    expect(second.coins?.[0]).toMatchObject({ amount: -600, key: `buy:${s.next + 1}` });
    expect(did(s, { do: "buy", item: "sap", count: 1 }).coins?.[0]?.amount).toBe(-80);
    expect(did(s, { do: "buy", item: "honey", count: 1 }).coins?.[0]?.amount).toBe(-200);
    expect(GAME.command({ do: "buy", item: "clay", count: 1 })).toBeNull();
    expect(GAME.command({ do: "buy", item: "glass", count: 0 })).toBeNull();
    expect(GAME.command({ do: "buy", item: "glass", count: 100 })).toBeNull();
    expect(refusal({ ...s, bag: { ...s.bag, honey: 950 } }, { do: "buy", item: "honey", count: 99 })).toBe("bag_full");
  });
});

describe("the hollow", () => {
  test("a critter is freed from the hollow and the party, but never the last one", () => {
    const one = started();
    expect(refusal(one, { do: "free", n: 1 })).toBe("last_critter");
    const { state } = did(withCritter(one, 2), { do: "free", n: 1 });
    expect(state.hollow.map((c) => c.n)).toEqual([2]);
    expect(state.party).toEqual([]);
    expect(refusal(state, { do: "walk", place: "guild-lanes", minutes: 15, sap: 0 })).toBe("no_party");
    expect(refusal(state, { do: "party", ns: [1] })).toBe("no_such_critter");
    expect(did(state, { do: "party", ns: [2] }).state.party).toEqual([2]);
  });

  test("a nickname is tidied as chat is, shown to its owner alone, and taken away by an empty one", () => {
    const s = started();
    const named = did(s, { do: "name", n: 1, name: "  Mossy​   Boi " }).state;
    expect(view(named).hollow[0]?.name).toEqual({ text: "Mossy Boi", shownTo: "owner" });
    expect(refusal(s, { do: "name", n: 1, name: "x".repeat(NUMBERS.name + 1) })).toBe("name_too_long");
    expect(refusal(s, { do: "name", n: 9, name: "Hi" })).toBe("no_such_critter");
    const cleared = did(named, { do: "name", n: 1, name: "   " }).state;
    expect(cleared.hollow[0]?.name).toBeUndefined();
    expect(view(cleared).hollow[0]?.name).toBeUndefined();
  });
});

describe("everyone", () => {
  test("a guest plays exactly as a member does, and every refusal is one of the closed set, in words", () => {
    const script: Command[] = [
      { do: "start", species: "fern" },
      { do: "walk", place: "cornton-fields", minutes: 60, sap: 1 },
      { do: "buy", item: "glass", count: 1 },
      { do: "home" },
      { do: "throw", sighting: 2, jar: "glass", honey: false },
      { do: "free", n: 1 },
      { do: "home" },
    ];
    const play = (guest: boolean) => {
      let s = GAME.create(ctxAt(T0, 3, guest));
      return script.map((c, i) => {
        const at = ctxAt(T0 + i * 20 * MINUTE, 40 + i, guest);
        const a = GAME.apply(GAME.advance(s, at), c, at);
        if (!isRefused(a)) s = a.state;
        return a;
      });
    };
    const [member, guest] = [play(false), play(true)];
    expect(guest).toEqual(member);
    expect(member.filter((a) => !isRefused(a)).length).toBeGreaterThan(3);
    for (const a of member) if (isRefused(a)) expect(Object.keys(REFUSALS)).toContain(a.refused);
  });
});

/**
 * Smog (SPEC-2 section 5.2): what a dirty piece finishes is made on its plot; every 100 ticks each
 * plot is counted against its ground (300 a minute, 450 and 600 with Clean ground and Cleaner ground
 * known) and each redwood standing on it (120); and the pieces that work on a plot at step 1, 2 or 3
 * work at 3, 2 or 1 fourths of their pace: as 3, 2 or 1 tick in 4 would, on average, exactly, and
 * with the yard short of power the two multiply.
 */
import { describe, expect, test } from "bun:test";

import { type Ctx, perMinute, whole } from "@sequoia-leaf/core";

import * as F from "../src/index.ts";
import { CLEAN_GROUND, fill, forget, idOf, learn } from "./goals.ts";
import { bareLand } from "./land.ts";
import { bareYard, fill as fillPad, pylons, rocketPad, THREE } from "./launch.ts";
import { bought, must } from "./yards.ts";

const SALVAGE = F.item("salvage");
/** The Old Workings' place in the land's list, and its corner. */
const WORKINGS = F.LAND.plots.findIndex((p) => p.plot === F.plotOn(F.LAND, "workings"));
const corner = F.LAND.plots[WORKINGS] ?? F.LAND.plots[0];
if (!corner) throw new Error("no Old Workings");
/** A tile so far east and south of the yard plot's corner, as `x` and `y`: the land may grow round it. */
const fromYard = (x: number, z: number): { x: number; y: number } => ({
  x: F.LAND.origin[0] + x,
  y: F.LAND.origin[1] + z,
});

/** A yard with every goal below `tier` (6 unless said) done but Clean ground and Cleaner ground (its ground clears 300 a minute) that owns the Long Meadow and The Old Workings, with pylons down to it from the depot. */
function workings(tier = 6): F.Yard {
  const y = forget(F.create({ seed: 1, tier }), CLEAN_GROUND);
  for (const plot of ["meadow", "workings"]) bought(y, plot);
  for (const z of [10, 14, 18, 22, 26, 30]) must(y, { do: "build", kind: "pylon", ...fromYard(10, z), dir: 0 });
  for (const x of [6, 2]) must(y, { do: "build", kind: "pylon", ...fromYard(x, 32), dir: 0 });
  return y;
}
/** Breakers at a grade (III unless said) along The Old Workings' bottom rows (clear ground), with power, so many of them: their tiles. */
function breakers(y: F.Yard, n: number, grade = 3): number[] {
  return Array.from({ length: n }, (_, k) => {
    const [x, z] = [(corner?.x ?? 0) + 1 + 3 * k, (corner?.y ?? 0) + 10];
    must(y, { do: "build", kind: "breaker", x, y: z, dir: 0, ...(grade > 1 ? { grade } : {}) });
    const i = F.at(y, x, z);
    if (!F.litAt(y, i)) throw new Error("a breaker with no power");
    return i;
  });
}
/** Runs the yard on a tick, every breaker kept in salvage and what each finishes taken away at once, as a line would. */
function run(y: F.Yard, at: readonly number[], ticks: number): void {
  const h = y.holders;
  for (let t = 0; t < ticks; t++) {
    for (const i of at) {
      const r = F.holderOf(y, i);
      while (F.held(h, r, SALVAGE) < 8) F.put(h, r, SALVAGE);
    }
    F.step(y);
    for (const i of at) h.out[F.holderOf(y, i)] = F.NONE;
  }
}
const level = (y: F.Yard): number => y.smog.level[WORKINGS] ?? 0;
/** Fells The Old Workings' one redwood, felling learned first, so that its ground alone clears it. */
function fellWorkings(y: F.Yard): void {
  learn(y, F.goal("felling"));
  const tree = F.LAND.trees.find((tiles) => F.LAND.plot[tiles[0] ?? 0] === WORKINGS)?.[0] ?? -1;
  must(y, { do: "fell", x: tree % F.LAND.w, y: Math.floor(tree / F.LAND.w), price: F.fellPrice(y) });
}
/** What one breaker of a grade on The Old Workings breaks in so many ticks, its smog held at a level, from just after a count. */
function counted(grade: number, smog: number, ticks: number): number {
  const y = workings();
  const at = breakers(y, 1, grade);
  while (y.tick % 100 !== 1) run(y, at, 1);
  F.setLevel(y, WORKINGS, smog);
  y.smog.made[WORKINGS] = 0;
  run(y, at, ticks);
  return y.smog.made[WORKINGS] ?? 0;
}

describe("the pieces that work", () => {
  test("work in the plumbing's order, by tile, whatever plot each is on, as before smog: a yard with none runs as it did", () => {
    // The Clay Bank comes before the yard's own plot in the land's list, and its rows run below the
    // yard's top rows: a mill on each, the yard's on a row above the bank's.
    const y = F.create({ seed: 1, tier: 5 });
    bought(y, "bank");
    must(y, { do: "build", kind: "pylon", ...fromYard(1, 4), dir: 0 });
    must(y, { do: "build", kind: "mill", ...fromYard(4, 1), dir: 0 });
    must(y, { do: "build", kind: "mill", ...fromYard(-2, 4), dir: 0 });
    const work = Array.from(F.rewire(y).work);
    const on = new Set(work.map((i) => y.land.plots[y.land.plot[i] ?? 0]?.plot));
    expect([on.has(F.plotOn(F.LAND, "yard")), on.has(F.plotOn(F.LAND, "bank"))]).toEqual([true, true]);
    expect(work).toEqual(work.toSorted((a, b) => a - b));
  });
});

describe("smog on a plot", () => {
  test("2 breakers III on The Old Workings, which has 1 redwood, stay at 0: 400 a minute made, 420 cleared", () => {
    const y = workings();
    const at = breakers(y, 2);
    let most = 0;
    for (let c = 0; c < 100; c++) {
      run(y, at, 100);
      most = Math.max(most, level(y));
    }
    expect(most).toBe(0);
  });

  test("3 reach step 1 after 34 counts, give or take 1, and then settle between step 1 and step 2", () => {
    const y = workings();
    const at = breakers(y, 3);
    const levels: number[] = [];
    while (y.tick % 100 !== 0) F.step(y);
    for (let c = 0; c < 400; c++) {
      run(y, at, 100);
      levels.push(level(y));
    }
    const first = levels.findIndex((v) => v >= 1000) + 1;
    expect(Math.abs(first - 34)).toBeLessThanOrEqual(1);
    const after = levels.slice(first + 10);
    expect([Math.min(...after) >= 1000 - 100, Math.max(...after) < 2000 + 100]).toEqual([true, true]);
    // It says what it is doing, and why at a slower pace.
    expect(F.status(y, at[0] ?? 0)?.line).toMatch(/^Breaking salvage, at (75|50)% of its pace: smog on this plot\.$/);
  });

  test("a plot at step 2 works at half its pace, exactly: a breaker on it breaks half as much; at step 1 a grade I one three fourths", () => {
    // Grade III does 4 half-ticks of work a tick, a thing every 12: at step 2, 2 a tick, 16 things in 96 ticks.
    expect(counted(3, 2000, 96)).toBe(16);
    // Grade I does 2 a tick: at step 1, 1.5 a tick, the quarters past a half-tick carried over, 12 things in 96 ticks.
    expect(counted(1, 1000, 96)).toBe(12);
  });

  test("a plot's pace changes only where its level is set, and a tick with no plot slowed reads no plot's pace", () => {
    const y = workings();
    const at = breakers(y, 1);
    expect([y.smog.slowed, Array.from(y.smog.pace).every((q) => q === 4)]).toEqual([0, true]);
    F.setLevel(y, WORKINGS, 2500);
    F.setLevel(y, WORKINGS, 2600);
    F.setLevel(y, 0, 1000);
    expect([y.smog.slowed, y.smog.pace[WORKINGS], y.smog.pace[0]]).toEqual([2, 2, 3]);
    F.setLevel(y, 0, 0);
    expect(y.smog.slowed).toBe(1);
    // Read back, the paces are worked out again from the levels kept.
    expect(F.decode(F.encode(y))?.smog.slowed).toBe(1);
    // With none slowed, a pace left wrong in the table is never read: the breaker breaks at full pace.
    F.setLevel(y, WORKINGS, 0);
    y.smog.pace[WORKINGS] = 1;
    while (y.tick % 100 !== 1) run(y, at, 1);
    y.smog.made[WORKINGS] = 0;
    run(y, at, 96);
    expect([y.smog.slowed, y.smog.made[WORKINGS]]).toEqual([0, 32]);
  });

  test("a slowed machine with nothing to work on carries no quarters over: they go on only as it works", () => {
    const y = workings();
    const i = breakers(y, 1, 1)[0] ?? 0;
    const r = F.holderOf(y, i);
    // Grade I does 2 half-ticks a tick; at step 1, 1.5: with no salvage it works on nothing, and carries nothing.
    F.setLevel(y, WORKINGS, 1000);
    for (let k = 0; k < 7; k++) F.step(y);
    expect([F.held(y.holders, r, SALVAGE), y.holders.quarter[r], y.holders.work[r]]).toEqual([0, 0, 0]);
    // Given salvage, it works: a quarter carried each tick that leaves one past a whole half-tick.
    F.put(y.holders, r, SALVAGE);
    F.step(y);
    expect([y.holders.work[r], y.holders.quarter[r]]).toEqual([1, 2]);
  });

  test("with the yard short of power, smog's share and power's multiply: at step 2 and half the power drawn, a fourth, never nothing", () => {
    const y = workings();
    const at = breakers(y, 1);
    // The depot gives half what is drawn (power in halves), and nothing else gives any: set by hand,
    // for no yard's pieces draw exactly twice its power.
    const { demand } = F.rewire(y);
    Object.assign(y.open, { depot: demand / 4 });
    F.rewire(y);
    expect(F.power(y).pace).toBe(0.5);
    while (y.tick % 100 !== 1) run(y, at, 1);
    F.setLevel(y, WORKINGS, 2000);
    y.smog.made[WORKINGS] = 0;
    run(y, at, 96);
    // 48 ticks with power, each at half of grade III's pace: 96 half-ticks, 8 things of 12 each.
    expect(y.smog.made[WORKINGS]).toBe(8);
    expect(F.machineRate(y, at[0] ?? 0).share).toBe(0.25);
  });

  test("a redwood felled stops clearing at the next count, the plumbing as it was: 120 a minute less, for good", () => {
    const y = workings();
    // 2 breakers III make 400 a minute, and the ground and its redwood clear 420: it stays at 0.
    const two = breakers(y, 2);
    run(y, two, 1000);
    expect([level(y), F.smogLine(y, WORKINGS)]).toEqual([
      0,
      expect.stringContaining("Cleared 420 /min: the ground 300, 1 redwood 120."),
    ]);
    // Felled, with nothing built since (the plumbing is not worked out again), the ground alone
    // clears 300: 100 a minute more is made than cleared, and the card says so.
    const plumbing = y.wire;
    fellWorkings(y);
    expect(F.smogLine(y, WORKINGS)).toContain("Cleared 300 /min: the ground 300.");
    while (y.tick % 100 !== 1) run(y, two, 1);
    run(y, two, 600);
    expect(y.wire).toBe(plumbing);
    expect(Math.abs(level(y) - 100)).toBeLessThanOrEqual(10);
    // Smog made on The Old Workings stays there: the Long Meadow next to it has none.
    const at = breakers(y, 3);
    run(y, at, 1000);
    const meadow = F.LAND.plots.findIndex((p) => p.plot === F.plotOn(F.LAND, "meadow"));
    expect([level(y) > 0, y.smog.level[meadow]]).toEqual([true, 0]);
  });

  test("its card counts what each dirty piece makes as that piece's own card says it: no more than its belt carries", () => {
    const y = workings();
    const i = breakers(y, 1)[0] ?? 0;
    const ahead = F.nextOf(y, i);
    must(y, { do: "build", kind: "belt", x: ahead % F.LAND.w, y: Math.floor(ahead / F.LAND.w), dir: 0 });
    // A grade III breaker breaks 200 a minute; the grade I belt it hands to carries 150, and so it makes 150 smog.
    const rate = F.machineRate(y, i);
    expect([rate.nominal, rate.effective]).toEqual([200, F.carried(1)]);
    expect(F.smogLine(y, WORKINGS)).toContain(`Made ${F.carried(1)} /min.`);
    expect(F.madeOn(y, WORKINGS)).toBe(rate.effective * (F.SMOG_OF[F.BREAKER] ?? 0));
  });

  test("is kept by its plot's name and checked; a yard with none keeps and checks as before", () => {
    const y = workings();
    const clean = F.encode(y);
    expect(JSON.parse(clean)).not.toHaveProperty("smog");
    const check = F.check(y);
    F.setLevel(y, WORKINGS, 1240);
    y.smog.made[WORKINGS] = 7;
    expect(JSON.parse(F.encode(y)).smog).toEqual({ workings: [1240, 7] });
    expect(F.check(y)).not.toBe(check);
    const back = F.decode(F.encode(y));
    expect([back?.smog.level[WORKINGS], back?.smog.made[WORKINGS], back && F.check(back)]).toEqual([
      1240,
      7,
      F.check(y),
    ]);
    // Never more than the most, whatever a record says.
    const record = { ...JSON.parse(F.encode(y)), smog: { workings: [99999, 3] } };
    expect(F.decode(JSON.stringify(record))?.smog.level[WORKINGS]).toBe(0);
  });

  test("a plot's plate gives what its pieces make and what it clears a minute as rows, and its smog and pace once slowed", () => {
    const y = workings();
    const cleared: F.PlateRow = ["Cleared", perMinute(F.smogClearsRate(y, WORKINGS))];
    expect(F.plateSmog(y, WORKINGS)).toEqual([cleared]);
    breakers(y, 2);
    const made = F.madeOn(y, WORKINGS);
    expect(made).toBeGreaterThan(0);
    expect(F.plateSmog(y, WORKINGS)).toEqual([["Made", perMinute(made)], cleared]);
    F.setLevel(y, WORKINGS, F.SMOG.steps[0]);
    expect(F.plateSmog(y, WORKINGS)).toEqual([
      ["Made", perMinute(F.madeOn(y, WORKINGS))],
      cleared,
      ["Smog", whole(F.SMOG.steps[0])],
      ["Pace", "75%"],
    ]);
  });

  test("smog words explain sources, thresholds, and counterplay plainly", () => {
    const y = workings();
    expect(F.KIND_INFO[F.BREAKER]?.what).toContain("Makes smog on its plot.");
    expect(F.KIND_INFO[F.kind("still")]?.what).toContain("Makes smog on its plot.");
    expect(F.KIND_INFO[F.kind("cracker")]?.what).toContain("Makes smog on its plot.");
    expect(F.smogClearsRate(y, WORKINGS)).toBe(420);
    expect([1, 2, 3].map((g) => F.machineSmogRate(F.BREAKER, g))).toEqual([100, 150, 200]);
    expect(F.machineSmogRate(F.BELT, 1)).toBe(0);
    breakers(y, 2);
    expect(F.smogSources(y, WORKINGS)).toEqual([{ kind: F.BREAKER, count: 2, across: 0, rate: 400 }]);
    expect(F.smogStepsLine(y, WORKINGS)).toBe("Slows machines here at 1,000 (75%), 2,000 (50%) and 3,000 (25%).");
    expect(F.smogAdvice(y.open)).not.toContain("fuel");
    expect(F.smogHint(y.open)).toContain("300 /min");
    expect(F.smogHint(y.open)).toContain("120 /min");
    F.setLevel(y, WORKINGS, 1240);
    // At step 1 (75% pace), 2 grade III breakers make 300 /min against 420 /min clearing.
    expect(F.smogBalance(y, WORKINGS)).toBe("Smog 1,240 of 3,000 (making 300 /min, clearing 420 /min).");
    learn(y, F.goal("powerhouse"));
    expect(F.smogAdvice(y.open)).toContain("cleaner fuel");
  });

  test("a cold powerhouse reports zero smog until fuelled, then reports its active fuel's rate", () => {
    const y = workings();
    learn(y, F.goal("powerhouse"));
    const [x, z] = [(corner?.x ?? 0) + 1, (corner?.y ?? 0) + 10];
    must(y, { do: "build", kind: "powerhouse", x, y: z, dir: 0 });
    const i = F.at(y, x, z);
    expect([F.smogRate(y, i), F.madeOn(y, WORKINGS), F.smogSources(y, WORKINGS)]).toEqual([0, 0, []]);
    // Fuelled with pitch (4 smog every 10 ticks = 240 /min), it reports 240 /min.
    F.put(y.holders, F.holderOf(y, i), F.item("pitch"));
    F.step(y);
    expect([F.smogRate(y, i), F.madeOn(y, WORKINGS), F.smogSources(y, WORKINGS)]).toEqual([
      240,
      240,
      [{ kind: F.kind("powerhouse"), count: 1, across: 0, rate: 240 }],
    ]);
  });
});

const ctx = (now: number): Ctx => ({
  now,
  player: { id: "p", guest: false },
  seed: 9,
  room: 0,
  awards: [],
  postcards: {},
});
const AT0 = 1_800_000_000_000;
const MINUTE_MS = 60_000;

/** A bare yard with all of tier 5 known whose one plot smogs: 3 breakers III, each fed from a full crate of salvage, into a shut crate. */
function smoggy(): F.Yard {
  const y = F.create({ land: bareLand(30, 12, [], [25, 5]), tier: 6, seed: 1 });
  for (const [x, z] of [
    [22, 10],
    [18, 10],
    [14, 10],
    [10, 10],
    [6, 10],
    [9, 4],
  ] as const)
    must(y, { do: "build", kind: "pylon", x, y: z, dir: 0 });
  for (const z of [1, 4, 7]) {
    must(y, { do: "build", kind: "crate", x: 3, y: z, dir: 0 });
    const r = F.holderOf(y, F.at(y, 3, z));
    for (let k = 0; k < y.open.crate; k++) F.put(y.holders, r, SALVAGE);
    must(y, { do: "build", kind: "breaker", x: 4, y: z, dir: 0, grade: 3 });
    must(y, { do: "build", kind: "belt", x: 6, y: z, dir: 0 });
    must(y, { do: "build", kind: "crate", x: 7, y: z, dir: 0 });
    must(y, { do: "crate", x: 7, y: z, open: false });
  }
  y.history = [];
  return y;
}

/**
 * A yard read back twice, as Leaf's copy and the page's: Leaf tends it to each mark (so long after
 * it is left) in slices of any size, the page runs on to Leaf's tick, and their checks are one at
 * each. Gives both, and the most smog the yard's one plot had at a mark.
 */
function bothCopies(start: F.Yard, marks: readonly number[]): { leaf: F.Yard; page: F.Yard; most: number } {
  const text = F.encode(start);
  const leaf = F.decode(text, start.land);
  const page = F.decode(text, start.land);
  if (!leaf || !page) throw new Error("does not read back");
  leaf.at = AT0;
  leaf.seen = F.here(leaf);
  page.seen = F.here(page);
  let most = 0;
  for (const after of marks) {
    for (let further = true; further;) {
      let left = 7777;
      further = F.FACTORY.tend?.(leaf, ctx(AT0 + after), () => left-- > 0) ?? false;
    }
    F.stepTo(page, leaf.tick);
    expect([after, F.check(page)]).toEqual([after, F.check(leaf)]);
    most = Math.max(most, leaf.smog.level[0] ?? 0);
  }
  return { leaf, page, most };
}

describe("Leaf's copy and the page's", () => {
  test("the same smoggy yard, tended by Leaf across 24 hours away and run on by the page tick by tick, gives one check all the way", () => {
    const marks = [
      ...Array.from({ length: 12 }, (_, m) => (m + 1) * MINUTE_MS),
      ...Array.from({ length: 24 }, (_, h) => (h + 1) * 60 * MINUTE_MS),
    ];
    // Its one plot is large, and its ground clears more than the breakers make (smog by area): it starts
    // at its plot's step 2 (`levelOn`).
    const y = smoggy();
    F.setLevel(y, 0, F.levelOn(y.land, 0, 2000));
    const { leaf, most } = bothCopies(y, marks);
    // It did smog, and was 24 hours away in all.
    expect(most).toBeGreaterThan(0);
    expect(Math.abs(leaf.tick - leaf.seen.tick - 24 * 60 * F.MINUTE)).toBeLessThan(F.MINUTE);
  });
});

const CLEAN = F.goal("cleanground");
const CLEANER = F.goal("cleanerground");
const SPARK = F.item("spark");
/** What the ground clears at a count with none of the research known, with Clean ground, and with Cleaner ground too, as the tables say. */
const GROUNDS = [F.SMOG.ground, F.GOALS[CLEAN]?.unlocks.ground ?? 0, F.GOALS[CLEANER]?.unlocks.ground ?? 0] as const;

/** The step of the research a smoggy plot's advice names, by its title, or "none". */
const named = (open: F.Open): string => F.GOALS[F.nextCleaning(open) ?? -1]?.title ?? "none";

/** Every goal of a tier not yet done, done as play would do it (research learned, nodes filled): the next tier opens. */
function throughTier(y: F.Yard, tier: number): void {
  for (const g of F.goalsBelow(tier + 1)) {
    if (y.open.done[g] === 1) continue;
    if (F.GOALS[g]?.kind === "research") learn(y, g);
    else {
      if (y.hand !== g) must(y, { do: "take", node: idOf(g) });
      fill(y);
    }
  }
}

describe("research that makes each plot's ground clear more smog", () => {
  test("the ground clears 50 a count, 75 with Clean ground known and 100 with Cleaner ground too, from the tables; each redwood 20 more", () => {
    expect([F.START.ground, ...GROUNDS, F.SMOG.redwood]).toEqual([50, 50, 75, 100, 20]);
    // Tier 7 open, so that both may be studied, and neither known; one plot of 192 tiles.
    const y = forget(F.create({ land: bareLand(16, 12, [], [8, 5]), tier: 7, seed: 1 }), CLEAN_GROUND);
    const yard = F.plotOn(y.land, "yard");
    const clears = (): number[] => [0, 1, 2, 3].map((trees) => F.clearsAt(y, yard, trees));
    expect(clears()).toEqual([50, 70, 90, 110]);
    learn(y, CLEAN);
    expect([y.open.ground, clears()]).toEqual([GROUNDS[1], [75, 95, 115, 135]]);
    learn(y, CLEANER);
    expect([y.open.ground, clears()]).toEqual([GROUNDS[2], [100, 120, 140, 160]]);
  });

  test("a plot whose machines make 400 a minute rises by 100 a minute without it, and holds with Clean ground known", () => {
    const levels = [false, true].map((known) => {
      const y = workings();
      // Its redwood felled, so that its ground alone clears it: 300 a minute, or 450.
      fellWorkings(y);
      if (known) learn(y, CLEAN);
      const at = breakers(y, 2);
      while (y.tick % 100 !== 0) run(y, at, 1);
      expect(F.madeOn(y, WORKINGS)).toBe(400);
      run(y, at, 3000);
      return level(y);
    });
    // 5 minutes: 2,000 made against 1,500 cleared without it, and against 2,250 with it.
    expect([Math.abs((levels[0] ?? 0) - 500) <= 10, levels[1]]).toEqual([true, 0]);
  });

  test("a plot over what its ground now clears is not changed at once: it falls at the new rate from the next count", () => {
    const y = workings();
    while (y.tick % 100 !== 50) F.step(y);
    F.setLevel(y, WORKINGS, 2000);
    // Counted without it: the ground's 50 and its redwood's 20.
    while (y.tick % 100 !== 1) F.step(y);
    expect(level(y)).toBe(1930);
    while (y.tick % 100 !== 50) F.step(y);
    learn(y, CLEAN);
    expect([y.open.ground, level(y), y.smog.pace[WORKINGS]]).toEqual([
      GROUNDS[1],
      1930,
      4 - F.stepOf(y.land, WORKINGS, 1930),
    ]);
    // From the next count on, 75 and 20 a count.
    while (y.tick % 100 !== 1) F.step(y);
    expect(level(y)).toBe(1835);
    for (let t = 0; t < 100; t++) F.step(y);
    expect(level(y)).toBe(1740);
  });

  test("what is open says it only once the research is known, keeps it past the next tier's opening and a launch, and it is never kept", () => {
    // Not to be studied in tier 5; in tier 6 once what it needs is known.
    expect(F.ready(F.create({ seed: 1, tier: 5 }).open, CLEAN)).toBe(false);
    const y = F.create({ seed: 1, tier: 6 });
    for (const n of F.GOALS[CLEAN]?.needs ?? []) learn(y, n);
    must(y, { do: "study", research: idOf(CLEAN) });
    const want = F.GOALS[CLEAN]?.want ?? F.counts();
    for (const f of F.FOLIOS) F.giveGoal(y, CLEAN, f, (want[f] ?? 0) - (f === SPARK ? 1 : 0));
    // Given all but one folio, it is not known, and the ground clears what it did.
    expect([y.line[0], y.open.done[CLEAN], y.open.ground]).toEqual([CLEAN, 0, GROUNDS[0]]);
    F.giveGoal(y, CLEAN, SPARK, 1);
    expect([y.open.done[CLEAN], y.open.ground]).toEqual([1, GROUNDS[1]]);
    // Kept as the goal's id among those done, and nothing else: read back, it is worked out again.
    const text = F.encode(y);
    expect(text).not.toContain('"ground"');
    const back = F.decode(text);
    expect([back?.open.ground, back && F.check(back)]).toEqual([GROUNDS[1], F.check(y)]);
    // The check reads none of what is open.
    const check = F.check(y);
    Object.assign(y.open, { ground: 999 });
    expect(F.check(y)).toBe(check);
    F.reopen(y);
    throughTier(y, 6);
    expect([y.open.tier, y.open.ground]).toEqual([7, GROUNDS[1]]);
    // A yard past tier 8 knows both, and "Three more lights" a step past them (12-12); a launch leaves what is open as it was.
    const pad = bareYard(32, 30, [27, 25]);
    const at = rocketPad(pad);
    pylons(pad);
    fillPad(pad, at, THREE, F.rocketSet(pad.set[at] ?? F.NONE)?.cells ?? 0);
    const lights = F.GOALS[F.goal("threelights")]?.unlocks.ground ?? 0;
    expect([pad.open.done[F.goal("threelights")], pad.open.ground, lights > (GROUNDS[2] ?? 0)]).toEqual([
      1,
      lights,
      true,
    ]);
    F.step(pad);
    expect([pad.launches.ever[0], pad.open.ground]).toEqual([1, lights]);
  });

  test("every card says what the yard's ground clears now: 300 a minute, 450 and 600, and points to the next step once it may be studied", () => {
    const y = workings(7);
    const STAR = F.goal("starfolio");
    const said = (): string[] => [
      F.smogLine(y, WORKINGS),
      F.clearsLine(y, WORKINGS),
      F.smogHint(y.open),
      F.smogBalance(y, WORKINGS),
      F.smogAdvice(y.open),
    ];
    const steps: [number, string][] = [];
    // Cleaner ground needs the Star folio as well as Clean ground: named only once both are known.
    for (const [g, next] of [
      [null, "Clean ground"],
      [CLEAN, null],
      [STAR, "Cleaner ground"],
      [CLEANER, null],
    ] as const) {
      if (g !== null) learn(y, g);
      const ground = F.groundRate(y.open);
      steps.push([ground, named(y.open)]);
      expect(F.smogClearsRate(y, WORKINGS)).toBe(ground + 120);
      expect(said()).toEqual([
        expect.stringContaining(`Cleared ${ground + 120} /min: the ground ${ground}, 1 redwood 120.`),
        `Clears ${ground + 120} smog /min: the ground ${ground}, 1 redwood 120.`,
        expect.stringContaining(`Ground clears ${ground} /min and each redwood clears 120 /min.`),
        expect.stringContaining(`clearing ${ground + 120} /min).`),
        next === null
          ? expect.not.stringContaining("in Research")
          : expect.stringContaining(` ${next}, in Research, makes each plot clear more smog.`),
      ]);
    }
    expect(steps).toEqual([
      [300, "Clean ground"],
      [450, "none"],
      [450, "Cleaner ground"],
      [600, "none"],
    ]);
    // Not named in tier 5, where it may not be studied; in tier 6 only once the still is known; and
    // once it is known there, nothing: Cleaner ground's tier is not open.
    const six = workings();
    const seen = [named(F.create({ seed: 1, tier: 5 }).open), named(six.open)];
    learn(six, F.goal("still"));
    seen.push(named(six.open));
    learn(six, CLEAN);
    seen.push(named(six.open));
    expect(seen).toEqual(["none", "none", "Clean ground", "none"]);
    expect(F.smogAdvice(six.open)).not.toContain("Research");
    // The research says what it does, as its unlock does.
    for (const [g, says] of [
      [CLEAN, "Each plot clears 450 smog /min by itself, up from 300."],
      [CLEANER, "Each plot clears 600 smog /min by itself, up from 450."],
    ] as const) {
      expect(F.unlockedBy(g, F.LAND).map((u) => u.says)).toEqual([says]);
      expect(F.RESEARCH.find((r) => r.id === idOf(g))?.what).toBe(says);
    }
  });

  test("a yard that comes to know Clean ground while Leaf tends it and the page runs it on gives one check all the way", () => {
    const start = smoggy();
    F.setLevel(start, 0, 1500);
    for (const n of F.GOALS[CLEAN]?.needs ?? []) learn(start, n);
    must(start, { do: "study", research: idOf(CLEAN) });
    const want = F.GOALS[CLEAN]?.want ?? F.counts();
    for (const f of F.FOLIOS) F.giveGoal(start, CLEAN, f, (want[f] ?? 0) - (f === SPARK ? 1 : 0));
    // A Study holding the last folio, which it works on and puts toward the research some ticks in.
    must(start, { do: "build", kind: "study", x: 12, y: 8, dir: 0 });
    const desk = F.at(start, 12, 8);
    F.put(start.holders, F.holderOf(start, desk), SPARK);
    expect([F.litAt(start, desk), start.open.ground]).toEqual([true, GROUNDS[0]]);
    start.history = [];
    const { leaf, page } = bothCopies(
      start,
      Array.from({ length: 30 }, (_, m) => (m + 1) * MINUTE_MS),
    );
    expect([leaf.open.ground, page.open.ground, leaf.open.done[CLEAN]]).toEqual([GROUNDS[1], GROUNDS[1], 1]);
  });
});

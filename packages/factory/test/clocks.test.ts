/**
 * A piece's clock (`clocks.ts`): exact over any number of ticks, at a rate typed per minute, a share
 * of 100%, or 1%; an assembler finishing more than one recipe a tick, asking between each for room
 * and parts; nothing lost when its output is blocked; its share of ticks times a yard's short power;
 * a burner linear in fuel and power; the draw on Satisfactory's curve in whole numbers; the command
 * refused by its unlocks and the yard's overclock slots, and undone; the clock kept in plans, copies,
 * moves and the yard's own bytes.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { wireOf } from "../src/wire.ts";
import { learn } from "./goals.ts";
import { bareLand } from "./land.ts";
import { give, must } from "./yards.ts";

const land = bareLand(34, 20, [], [26, 10]);
const TOOL = F.item("tool");
const ASSEMBLER = F.kind("assembler");
const BENCH = F.kind("bench");

/** A yard of tier 5 with the assembler studied, clocks unlocked both ways with `slots` slots, power past any it draws, and nothing to undo. */
function yard(slots = 3): F.Yard {
  const y = F.create({ land, tier: 5, seed: 1 });
  learn(y, F.goal("assembler"));
  y.open = { ...y.open, underclock: true, overclock: true, slots, depot: 10_000 };
  F.changed(y);
  y.history = [];
  return y;
}

/** A machine of a kind and grade built at (x, 10) facing east and told to make tools: its own tile. */
function machine(y: F.Yard, k: F.Kind, grade: number, x = 20): number {
  const did = F.build(y, k, x, 10, 0, Infinity, { grade });
  if (!did.ok) throw new Error(did.why);
  expect(F.setRecipe(y, x, 10, TOOL)).toBeNull();
  return F.at(y, x, 10);
}

/** Sets the piece on a tile to `n/d`, as the command does. */
function clocked(y: F.Yard, i: number, n: number, d: number): void {
  must(y, { do: "clock", tiles: [i], n, d });
}

/** Keeps a machine fed with its recipe's parts: enough for four tools for each bench an assembler stands in for. */
function fed(y: F.Yard, r: number): void {
  for (const part of F.RECIPE[TOOL]?.from ?? []) while (F.held(y.holders, r, part) < 36) F.put(y.holders, r, part);
}

/** Takes away everything a machine has finished, and says how many. */
function taken(y: F.Yard, r: number): number {
  const n = (y.holders.out[r] === F.NONE ? 0 : 1) + (y.holders.more[r] ?? 0);
  y.holders.out[r] = F.NONE;
  y.holders.more[r] = 0;
  return n;
}

/** Runs a fed machine `ticks` ticks, its finished things taken each tick, and asks after each that it has made `want(t)` in all. */
function runs(y: F.Yard, i: number, ticks: number, want: (t: number) => number): void {
  const r = F.holderOf(y, i);
  let made = 0;
  for (let t = 1; t <= ticks; t++) {
    fed(y, r);
    F.step(y);
    made += taken(y, r);
    if (made !== want(t)) throw new Error(`tick ${t}: made ${made}, the fraction says ${want(t)}`);
  }
  expect(made).toBe(want(ticks));
}

describe("a clocked machine makes exactly what its clock says", () => {
  // The grade III assembler on tools does 36 of a tool's 40 half-ticks a tick: 0.9 a tick at 100%, more than one past 112%.
  test.each([
    [112, 100],
    [150, 100],
    [250, 100],
  ])("a grade III assembler making tools at %i/%i, for 100,000 ticks, every tick", (n, d) => {
    const y = yard();
    const i = machine(y, ASSEMBLER, 3);
    clocked(y, i, n, d);
    runs(y, i, 100_000, (t) => Math.floor((36 * n * t) / (d * 40)));
  });
  test("at 250% it finishes two or three tools a tick, as the fraction says, and no more than three", () => {
    const y = yard();
    const i = machine(y, ASSEMBLER, 3);
    clocked(y, i, 5, 2);
    const r = F.holderOf(y, i);
    const each = new Set<number>();
    for (let t = 1; t <= 40; t++) {
      fed(y, r);
      F.step(y);
      each.add(taken(y, r));
    }
    expect([...each].toSorted((a, b) => a - b)).toEqual([2, 3]);
  });
  test("37.5 a minute, 100/3 percent and 1%, over 100,000 ticks, on an assembler and a bench", () => {
    // Flat out a grade III assembler makes 540 tools a minute: 37.5 is 5/72 of it.
    for (const [k, grade, pace, n, d] of [
      [ASSEMBLER, 3, 36, 5, 72],
      [ASSEMBLER, 3, 36, 1, 3],
      [ASSEMBLER, 3, 36, 1, 100],
      [BENCH, 1, 2, 1, 3],
      [BENCH, 1, 2, 1, 100],
    ] as const) {
      const y = yard();
      const i = machine(y, k, grade);
      clocked(y, i, n, d);
      runs(y, i, 100_000, (t) => Math.floor((pace * n * t) / (d * 40)));
    }
    // 37.5 a minute for 10,000 seconds.
    expect(Math.floor((36 * 5 * 100_000) / (72 * 40))).toBe(6250);
  });
  test("a piece that holds one finished thing does no more than one's work a tick, even at 250% at its highest grade: it does its tick's work in one go", () => {
    const top = F.openOf(F.ALL_GOALS).kinds;
    for (const k of F.ALL_KINDS) {
      if (!F.hasClock(k) || F.BURNS[k] || (F.TIMES_MOST[k] ?? 1) > 1) continue;
      const most = Math.ceil((F.PACE[top[k] ?? 0] ?? 0) * 2.5);
      const works = [
        ...(F.MADE_BY[k] ?? []).map((r) => r.work),
        F.WORK_OF[k] ?? 0,
        F.MIX_OF[k]?.work ?? 0,
        F.GROW_OF[k]?.work ?? 0,
      ].filter((w) => w > 0);
      expect([F.kindName(k), Math.min(...works) >= most]).toEqual([F.kindName(k), true]);
    }
  });
});

describe("a clocked machine blocked", () => {
  test("holds what it finished and stops, losing nothing: parts used are what it made", () => {
    const y = yard();
    const i = machine(y, ASSEMBLER, 3);
    clocked(y, i, 5, 2);
    const r = F.holderOf(y, i);
    fed(y, r);
    const plank = F.item("plank");
    const before = F.held(y.holders, r, plank);
    for (let t = 0; t < 50; t++) F.step(y);
    // Out and eight behind it: as many as it may hold, and no more.
    expect([y.holders.out[r], y.holders.more[r]]).toEqual([TOOL, (F.TIMES_MOST[ASSEMBLER] ?? 0) - 1]);
    expect(before - F.held(y.holders, r, plank)).toBe(F.TIMES_MOST[ASSEMBLER] ?? 0);
    // Let go, it goes on.
    expect(taken(y, r)).toBe(9);
    fed(y, r);
    F.step(y);
    expect(taken(y, r)).toBeGreaterThan(0);
  });
});

describe("a clock and short power", () => {
  test("multiply exactly: the machine works the ticks the store lets it, and its clock's share of those", () => {
    const y = yard();
    const i = machine(y, ASSEMBLER, 3);
    clocked(y, i, 1, 3);
    y.open = { ...y.open, depot: 10 };
    F.changed(y);
    const wire = wireOf(y);
    const [supply, demand] = [wire.steady, wire.demand];
    expect(supply).toBeLessThan(demand);
    // The store as the tick keeps it: the ticks it lets the machines work, counted.
    const worked = [0];
    let store = 0;
    for (let t = 1; t <= 30_000; t++) {
      store += supply;
      const works = store >= demand;
      if (works) store -= demand;
      worked.push((worked[t - 1] ?? 0) + (works ? 1 : 0));
    }
    runs(y, i, 30_000, (t) => Math.floor((36 * (worked[t] ?? 0)) / (3 * 40)));
    expect(y.charge).toBe(store);
    expect((worked[30_000] ?? 0) / 30_000).toBeCloseTo(supply / demand, 3);
  });
});

describe("a clocked burner", () => {
  test.each([
    [1, 3],
    [5, 2],
  ])("at %i/%i burns its fuel and gives its power in that share, exactly", (n, d) => {
    const y = yard();
    expect(F.build(y, F.kind("boiler"), 24, 14, 0, Infinity).ok).toBe(true);
    const i = F.at(y, 24, 14);
    const r = F.holderOf(y, i);
    clocked(y, i, n, d);
    const deadfall = F.item("deadfall");
    const ticks = F.BURNS[F.kind("boiler")]?.fuels[0]?.ticks ?? 0;
    const gives = F.BURNS[F.kind("boiler")]?.gives ?? 0;
    let took = 0;
    for (let t = 1; t <= 10_000; t++) {
      while (F.held(y.holders, r, deadfall) < 8) {
        F.put(y.holders, r, deadfall);
        took++;
      }
      const steady = wireOf(y).steady;
      F.step(y);
      expect(y.supply - steady).toBe(Math.floor((gives * n) / d));
      const burned = (took - F.held(y.holders, r, deadfall)) * ticks - (y.holders.fuel[r] ?? 0);
      if (burned !== Math.floor((n * t) / d)) throw new Error(`tick ${t}: burned ${burned}`);
    }
  });
});

describe("what a clocked piece draws", () => {
  test("is the formula's at each whole percent, to the millionth", () => {
    for (let p = 1; p <= 250; p++)
      expect(Math.abs(F.curveAt({ n: p, d: 100 }) - 1e6 * (p / 100) ** Math.log2(2.5))).toBeLessThanOrEqual(0.5);
  });
  test("twice the output costs two and a half times the power, half of it 40%, and between whole percents it goes straight", () => {
    const y = yard();
    const i = machine(y, ASSEMBLER, 3);
    const base = F.drawOf(y, i);
    expect(base).toBe(F.drawnAt(ASSEMBLER, 3));
    const at = (n: number, d: number): number => {
      clocked(y, i, n, d);
      return F.drawOf(y, i);
    };
    expect([at(2, 1), at(1, 2)]).toEqual([base * 2.5, base * 0.4]);
    const [lo, mid, hi] = [at(33, 100), at(1, 3), at(34, 100)];
    expect(lo < mid && mid < hi).toBe(true);
    expect(F.curveAt({ n: 1, d: 3 })).toBe(
      F.curveAt({ n: 33, d: 100 }) + Math.floor((F.curveAt({ n: 34, d: 100 }) - F.curveAt({ n: 33, d: 100 })) / 3),
    );
    // The plumbing asks the same.
    expect(wireOf(y).demand).toBe(F.drawOf(y, i));
  });
});

describe("setting a clock", () => {
  test("is refused below or above 100% until each is unlocked, past 1% to 250%, and past the slots free", () => {
    const y = yard(0);
    const i = machine(y, ASSEMBLER, 3);
    y.open = { ...y.open, underclock: false, overclock: false };
    const tries = (n: number, d: number): string => {
      const did = give(y, { do: "clock", tiles: [i], n, d });
      return "refused" in did ? did.why : "done";
    };
    expect(tries(1, 2)).toBe("Clocks below 100% are not unlocked yet");
    expect(tries(3, 2)).toBe("Clocks above 100% are not unlocked yet");
    y.open = { ...y.open, underclock: true, overclock: true };
    expect(tries(3, 2)).toBe("That uses 1 overclock slot. The yard has 0 free");
    expect(F.readCommand({ tick: 0, do: "clock", tiles: [i], n: 1, d: 101 })).toBeNull();
    expect(F.readCommand({ tick: 0, do: "clock", tiles: [i], n: 251, d: 100 })).toBeNull();
    expect(tries(1, 1)).toBe("That is its clock already");
    expect(tries(1, 2)).toBe("done");
  });
  test("sets pieces each to its own clock in one command, whole or refused whole, and one Undo puts them all back", () => {
    const y = yard(3);
    const [a, b] = [machine(y, ASSEMBLER, 3, 14), machine(y, ASSEMBLER, 3, 20)];
    const clocks = (): (F.Clock | null)[] => [a, b].map((i) => F.clockAt(y.holders, F.holderOf(y, i)));
    const tries = (tiles: number[], each: F.Clock[]): string => {
      const did = give(y, { id: `e${y.history.length}`, do: "clocks", tiles, each });
      return "refused" in did ? did.why : "done";
    };
    // Together they would use 4 slots of 3: neither is set.
    expect(
      tries(
        [a, b],
        [
          { n: 5, d: 2 },
          { n: 3, d: 2 },
        ],
      ),
    ).toBe("That uses 4 overclock slots. The yard has 3 free");
    expect(clocks()).toEqual([null, null]);
    expect(
      tries(
        [a, b],
        [
          { n: 3, d: 5 },
          { n: 2, d: 3 },
        ],
      ),
    ).toBe("done");
    expect(clocks()).toEqual([
      { n: 3, d: 5 },
      { n: 2, d: 3 },
    ]);
    expect(
      tries(
        [a, b],
        [
          { n: 3, d: 5 },
          { n: 2, d: 3 },
        ],
      ),
    ).toBe("That is its clock already");
    // A tile with no clock, a piece named twice, and a clock for each tile or none of it is read.
    expect(
      tries(
        [a, F.at(y, 2, 2)],
        [
          { n: 1, d: 2 },
          { n: 1, d: 2 },
        ],
      ),
    ).toBe("There is nothing here with a clock");
    expect(
      tries(
        [a, a],
        [
          { n: 1, d: 2 },
          { n: 1, d: 3 },
        ],
      ),
    ).toBe("There is nothing here with a clock");
    expect(F.readCommand({ tick: 0, do: "clocks", tiles: [a, b], each: [{ n: 1, d: 2 }] })).toBeNull();
    expect(F.readCommand({ tick: 0, do: "clocks", tiles: [a], each: [{ n: 1, d: 101 }] })).toBeNull();
    // Each side of 100% is asked of the yard, as the clock command asks it.
    y.open = { ...y.open, overclock: false };
    expect(
      tries(
        [a, b],
        [
          { n: 1, d: 2 },
          { n: 3, d: 2 },
        ],
      ),
    ).toBe("Clocks above 100% are not unlocked yet");
    y.open = { ...y.open, overclock: true, underclock: false };
    expect(
      tries(
        [a, b],
        [
          { n: 1, d: 2 },
          { n: 3, d: 2 },
        ],
      ),
    ).toBe("Clocks below 100% are not unlocked yet");
    y.open = { ...y.open, underclock: true };
    expect(clocks()).toEqual([
      { n: 3, d: 5 },
      { n: 2, d: 3 },
    ]);
    must(y, { id: "u-each", do: "undo", entry: y.history.at(-1)?.id ?? "" });
    expect(clocks()).toEqual([null, null]);
  });
  test("sets a selection whole or refuses it whole, frees slots as clocks are lowered, pieces taken away and commands undone", () => {
    const y = yard(3);
    const [a, b] = [machine(y, ASSEMBLER, 3, 14), machine(y, ASSEMBLER, 3, 20)];
    const tries = (tiles: number[], n: number, d: number): string => {
      const did = give(y, { id: `c${y.history.length}${n}`, do: "clock", tiles, n, d });
      return "refused" in did ? did.why : "done";
    };
    expect(tries([a, b], 2, 1)).toBe("That uses 4 overclock slots. The yard has 3 free");
    expect([F.clockAt(y.holders, F.holderOf(y, a)), F.clockAt(y.holders, F.holderOf(y, b))]).toEqual([null, null]);
    expect(tries([a, b], 3, 2)).toBe("done");
    expect(F.slotsUsed(y)).toBe(2);
    expect(tries([a], 5, 2)).toBe("That uses 3 overclock slots. The yard has 2 free");
    expect(tries([b], 1, 2)).toBe("done");
    expect(tries([a], 5, 2)).toBe("done");
    expect(F.slotsUsed(y)).toBe(3);
    must(y, { id: "u1", do: "undo", entry: y.history.at(-1)?.id ?? "" });
    expect([F.clockAt(y.holders, F.holderOf(y, a)), F.slotsUsed(y)]).toEqual([{ n: 3, d: 2 }, 1]);
    must(y, { do: "remove", x: 14, y: 10 });
    expect(F.slotsUsed(y)).toBe(0);
  });
});

/** A yard with an assembler at 3/2 and a bench at 1/3. */
function two(): { y: F.Yard; a: number; b: number } {
  const y = yard();
  const [a, b] = [machine(y, ASSEMBLER, 3, 14), machine(y, BENCH, 1, 20)];
  F.setFrontInputs(y, 14, 10, false); // Keep the assembler and its clock history at version 27.
  clocked(y, a, 3, 2);
  clocked(y, b, 1, 3);
  return { y, a, b };
}
/** The clock of the piece on (x, 10). */
const clockOn = (y: F.Yard, x: number): F.Clock | null =>
  F.clockAt(y.holders, F.holderOf(y, F.pieceOf(y, F.at(y, x, 10))));

describe("a clock is kept", () => {
  test("in the yard's bytes, with what it carries, as version 27; a yard with none is kept as before", () => {
    const { y, a } = two();
    for (let t = 0; t < 7; t++) F.step(y);
    const text = F.encode(y);
    expect(JSON.parse(text).v).toBe(F.CLOCKED);
    expect(F.keptLater(text, land)).toBe(false);
    const back = F.decode(text, land);
    if (!back) throw new Error("does not read");
    expect([clockOn(back, 14), clockOn(back, 20)]).toEqual([
      { n: 3, d: 2 },
      { n: 1, d: 3 },
    ]);
    expect(back.holders.carry[F.holderOf(back, a)]).toBe(y.holders.carry[F.holderOf(y, a)]);
    expect([back.charge, F.check(back)]).toEqual([y.charge, F.check(y)]);
    const plain = yard();
    machine(plain, BENCH, 1);
    expect(JSON.parse(F.encode(plain)).v).not.toBe(F.CLOCKED);
  });
  test("in a blueprint and a copy, each as far as the yard allows, and in a move", () => {
    const { y } = two();
    const tiles = [F.at(y, 14, 10), F.at(y, 20, 10)];
    expect(F.saveBlueprint(y, 0, tiles)).toBeNull();
    const back = F.decode(F.encode(y), land);
    expect(back?.blueprints[0]?.clocks).toEqual(y.blueprints[0]?.clocks);
    const placed = F.blueprintAt(y, 0, 0, 14, 14) ?? [];
    must(y, { do: "placeBlueprint", slot: 0, turns: 0, x: 14, y: 14 });
    expect(placed.map((p) => F.clockAt(y.holders, F.holderOf(y, F.pieceOf(y, F.at(y, p.x, p.y)))))).toEqual([
      { n: 3, d: 2 },
      { n: 1, d: 3 },
    ]);
    // The yard's 3 slots: the first assembler's 1 and the copy's 1; a third copy of it has 1 left, a fourth none.
    must(y, { do: "copy", tiles, turns: 0, x: 14, y: 2 });
    must(y, { do: "copy", tiles: [F.at(y, 14, 10)], turns: 0, x: 26, y: 2 });
    expect(F.slotsUsed(y)).toBe(3);
    must(y, { do: "copy", tiles: [F.at(y, 14, 10)], turns: 0, x: 2, y: 14 });
    expect([F.slotsUsed(y), F.clockAt(y.holders, F.holderOf(y, F.pieceOf(y, F.at(y, 2, 14))))]).toEqual([3, null]);
    must(y, { do: "move", tiles: [F.at(y, 20, 10)], turns: 0, x: 8, y: 2 });
    expect(F.clockAt(y.holders, F.holderOf(y, F.pieceOf(y, F.at(y, 8, 2))))).toEqual({ n: 1, d: 3 });
  });
  test("by Another, which builds with the clock of the piece it was picked from", () => {
    const y = yard();
    must(y, { do: "build", kind: "bench", x: 20, y: 10, dir: 0, clock: { n: 1, d: 3 } });
    expect(clockOn(y, 20)).toEqual({ n: 1, d: 3 });
  });
  test("by Undo, which stands a piece taken away again with its clock", () => {
    const { y } = two();
    must(y, { id: "r1", do: "remove", x: 20, y: 10 });
    must(y, { id: "u1", do: "undo", entry: "r1" });
    expect(clockOn(y, 20)).toEqual({ n: 1, d: 3 });
  });
  test("and old yards read at 100% everywhere", () => {
    const y = yard();
    machine(y, ASSEMBLER, 3);
    const back = F.decode(F.encode(y), land);
    if (!back) throw new Error("does not read");
    expect(Array.from(back.holders.den.subarray(0, back.holders.size)).every((d) => d === 0)).toBe(true);
  });
});

/**
 * What reads a clocked piece outside the tick reads it as it runs: the yard's flow counts every piece
 * that works or burns at its clock (`flow`), the power book counts what each burner gave (`powerSummary`),
 * and a yard read back from its text is the yard it was, at every tick, whatever a clock has left in a
 * piece's work.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { folioOf, freeResearch, idOf } from "./goals.ts";
import { bareLand } from "./land.ts";
import { must } from "./yards.ts";

/** 1%, 100/3%, 240% and 250%. */
const CLOCKS = [
  [1, 100],
  [1, 3],
  [12, 5],
  [5, 2],
] as const;
/** Deposits along the top row, one for each gatherer. */
const land = bareLand(
  64,
  44,
  [0, 1, 2, 3].map((x) => [2 + x * 2, 1, "deadfall"] as const),
  [60, 40],
);

/** A yard with every goal done, clocks unlocked both ways with slots past any count, and power past any draw. */
function yard(): F.Yard {
  const y = F.create({ land, tier: 11, seed: 1 });
  y.open = { ...y.open, underclock: true, overclock: true, slots: 1000, depot: 1_000_000 };
  y.history = [];
  return y;
}

/** Every tile within power's reach, as pylons would put it, so that what stands anywhere works. */
function lit(y: F.Yard): void {
  y.lit.fill(1);
  y.powered = true;
  F.changed(y);
}

/** The kinds that make by recipe, each kind that breaks a mix, and those that burn for power: kinds with a clock. */
const MAKERS = F.ALL_KINDS.filter((k) => F.hasClock(k) && (F.MADE_BY[k] ?? []).length > 0);
const MIXERS = F.ALL_KINDS.filter((k) => F.MIX_OF[k] !== null && F.hasClock(k));
const BURNERS = F.ALL_KINDS.filter((k) => F.BURNS[k] !== null);

/** Builds a piece on the first spot of `spots` it stands on, and for a machine the first recipe it may make: its own tile, or -1. */
function stood(y: F.Yard, k: F.Kind, grade: number, spots: [number, number][]): number {
  for (let s = spots.shift(); s; s = spots.shift()) {
    if (!F.build(y, k, s[0], s[1], 0, Infinity, { grade }).ok) continue;
    for (const rec of F.MADE_BY[k] ?? []) if (F.setRecipe(y, s[0], s[1], rec.out) === null) break;
    return F.at(y, s[0], s[1]);
  }
  return -1;
}

/** The spots of a grid over the yard, five tiles apart, below the deposits. */
const grid = (): [number, number][] =>
  Array.from({ length: 11 * 7 }, (_, n): [number, number] => [2 + (n % 11) * 5, 5 + Math.floor(n / 11) * 5]);

/** Keeps a piece fed with what it works on or burns, and takes what it finished. */
function tend(y: F.Yard, i: number): void {
  const h = y.holders;
  const r = F.holderOf(y, i);
  const k = y.kind[i] ?? F.NONE;
  const want = [
    ...(F.RECIPE[y.set[i] ?? F.NONE]?.from ?? []),
    ...(F.MIX_OF[k] ? [F.MIX_OF[k].from] : []),
    ...(F.BURNS[k]?.fuels.map((f) => f.fuel) ?? []),
  ];
  for (const n of want) while (F.held(h, r, n) < 4) F.put(h, r, n);
  h.out[r] = F.NONE;
  h.more[r] = 0;
  h.also[r] = F.NONE;
}

/** Runs a yard `ticks` ticks, its pieces tended, and asks after each that it reads back from its text as itself. */
function readsBack(y: F.Yard, tiles: readonly number[], ticks: number, name: string): void {
  for (let t = 1; t <= ticks; t++) {
    for (const i of tiles) tend(y, i);
    F.step(y);
    const back = F.decode(F.encode(y), y.land);
    if (!back || F.check(back) !== F.check(y)) throw new Error(`${name}: tick ${t} does not read back as itself`);
  }
}

describe("a yard read back from its text is the yard it was, at every tick", () => {
  test.each(CLOCKS.map(([n, d]) => [`${n}/${d}`, n, d] as const))(
    "every kind that makes, breaks a mix, gathers or burns, at every grade, at %s",
    (name, n, d) => {
      const y = yard();
      const spots = grid();
      const gathering = [0, 1, 2, 3].map((x): [number, number] => [2 + x * 2, 1]);
      const tiles: number[] = [];
      for (const k of [...MAKERS, ...MIXERS, ...BURNERS, F.GATHERING])
        for (let g = 1; g <= Math.max(1, y.open.kinds[k] ?? 0); g++) {
          const i = stood(y, k, F.isGraded(k) ? g : 1, k === F.GATHERING ? gathering : spots);
          if (i >= 0) tiles.push(i);
        }
      lit(y);
      must(y, { do: "clock", tiles, n, d });
      expect(tiles.length).toBe(MAKERS.length * 3 + MIXERS.length * 3 + BURNERS.length + 4);
      readsBack(y, tiles, 2000, name);
    },
    120_000,
  );

  test.each(CLOCKS.map(([n, d]) => [`${n}/${d}`, n, d] as const))(
    "a Study at grade 3 at %s",
    (name, n, d) => {
      // Tier 5, whose Study goes to grade 3: at 250% its go leaves more past a folio than an unclocked one's does.
      const research = freeResearch(5)[0];
      if (research === undefined) throw new Error("no research");
      const { folio } = folioOf(research);
      const y = F.create({ land: bareLand(13, 9, [], [9, 4]), tier: 5, seed: 1 });
      y.open = { ...y.open, underclock: true, overclock: true, slots: 1000, depot: 1_000_000 };
      must(y, { do: "build", kind: "study", x: 5, y: 7, dir: 0, grade: 3 });
      must(y, { do: "study", research: idOf(research) });
      const i = F.at(y, 5, 7);
      must(y, { do: "clock", tiles: [i], n, d });
      const r = F.holderOf(y, i);
      for (let t = 1; t <= 2000 && y.line[0] === research; t++) {
        while (F.held(y.holders, r, folio) < 4) F.put(y.holders, r, folio);
        F.step(y);
        const back = F.decode(F.encode(y), y.land);
        if (!back || F.check(back) !== F.check(y)) throw new Error(`${name}: tick ${t} does not read back as itself`);
      }
    },
    60_000,
  );
});

describe("a yard of clocked pieces, as its screens read it", () => {
  /** One of each kind that makes, at grade 1, a gatherer, and both kinds that burn, each at a clock of its own, every tile lit. */
  function clockedYard(): { y: F.Yard; tiles: number[] } {
    const y = yard();
    const spots = grid();
    const tiles = [...MAKERS, ...BURNERS].map((k) => stood(y, k, 1, spots));
    tiles.push(stood(y, F.GATHERING, 1, [[2, 1]]));
    tiles.push(stood(y, F.BOILER, 1, spots));
    lit(y);
    // The last boiler stays at 100%, beside the clocked ones.
    tiles.slice(0, -1).forEach((i, k) => {
      const [n, d] = CLOCKS[k % CLOCKS.length] ?? [1, 1];
      must(y, { do: "clock", tiles: [i], n, d });
    });
    for (const i of tiles) tend(y, i);
    for (let t = 0; t < 3; t++) F.step(y);
    for (const i of tiles) tend(y, i);
    return { y, tiles };
  }

  test("the yard's flow is every piece's rate at its clock, and what burns needs its fuel at its clock", () => {
    const { y, tiles } = clockedYard();
    const [made, needed] = [F.counts(), F.counts()];
    F.flow(y, made, needed);
    const [want, need] = [F.counts(), F.counts()];
    for (const i of tiles) {
      const k = y.kind[i] ?? F.NONE;
      if (!F.isKind(k)) throw new Error("no piece");
      const r = F.holderOf(y, i);
      const c = F.clockAt(y.holders, r) ?? { n: 1, d: 1 };
      const rec = F.RECIPE[y.set[i] ?? F.NONE];
      const fuel = F.BURNS[k]?.fuels[0];
      if (fuel) need[fuel.fuel] = (need[fuel.fuel] ?? 0) + ((F.MINUTE / fuel.ticks) * c.n) / c.d;
      if (k === F.GATHERING) want[F.item("deadfall")] = (want[F.item("deadfall")] ?? 0) + F.machineRate(y, i).effective;
      if (!rec) continue;
      const runs = F.machineRate(y, i, rec).effective;
      expect([F.kindName(k), runs > 0]).toEqual([F.kindName(k), true]);
      want[rec.out] = (want[rec.out] ?? 0) + runs;
      if (rec.also !== F.NONE) want[rec.also] = (want[rec.also] ?? 0) + runs;
      rec.from.forEach((n, p) => (need[n] = (need[n] ?? 0) + runs * (rec.need[p] ?? 1)));
    }
    for (const n of F.ALL_ITEMS) {
      expect([F.itemName(n), made[n] ?? 0]).toEqual([F.itemName(n), expect.closeTo(want[n] ?? 0, 9)]);
      expect([F.itemName(n), needed[n] ?? 0]).toEqual([F.itemName(n), expect.closeTo(need[n] ?? 0, 9)]);
    }
  });

  test("every reader of a piece a card shows says it at its clock: its rate and draw (`machineRate`), a burner's power (`status`)", () => {
    const { y, tiles } = clockedYard();
    for (const i of tiles) {
      const k = y.kind[i] ?? F.NONE;
      if (!F.isKind(k)) throw new Error("no piece");
      const c = F.clockAt(y.holders, F.holderOf(y, i)) ?? { n: 1, d: 1 };
      const rate = F.machineRate(y, i);
      expect([F.kindName(k), rate.draw]).toEqual([F.kindName(k), F.drawOf(y, i) / F.POWER]);
      const line = F.status(y, i)?.line ?? "";
      const gives = F.BURNS[k]?.gives;
      if (gives !== undefined)
        expect([F.kindName(k), line]).toEqual([
          F.kindName(k),
          expect.stringContaining(`Makes ${Math.floor((gives * c.n) / c.d) / F.POWER} power`),
        ]);
    }
  });

  test("the power panel's rows add up to the supply and the demand, each burner as it gave", () => {
    const { y } = clockedYard();
    const p = F.powerSummary(y);
    const thousandths = (v: number): number => Math.round(v * F.POWER);
    expect(thousandths(p.depot + p.gives.reduce((n, g) => n + g.gives, 0))).toBe(thousandths(p.supply));
    expect(thousandths(p.draws.reduce((n, d) => n + d.drawn, 0))).toBe(thousandths(p.demand));
    // Two boilers burning, one at its clock and one at 100%: 30 power, and 30 at the clock's share.
    const boilers = p.gives.find((g) => g.kind === F.BOILER);
    const c = F.clockAt(y.holders, F.holderOf(y, y.kind.indexOf(F.BOILER))) ?? { n: 1, d: 1 };
    const gives = (F.BURNS[F.BOILER]?.gives ?? 0) / F.POWER;
    expect(boilers && [boilers.giving, boilers.idle, thousandths(boilers.gives)]).toEqual([
      2,
      0,
      thousandths(gives + Math.floor((gives * F.POWER * c.n) / c.d) / F.POWER),
    ]);
  });
});

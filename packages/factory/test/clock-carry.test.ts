/**
 * What a clocked piece carries (`Holders.carry`) is conserved: work it earned past whole units, or fuel
 * it has burned of a tick. No command makes or loses it but by rounding, against the player: a clock
 * set, a piece stood over, Undo, a yard read back. A piece with nothing to work on earns nothing; a
 * burner never gives power for fuel it has not burned. Overclock slots a yard uses past its own may
 * stay, never grow. The power book holds the sums of yards far past today's.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { wireOf } from "../src/wire.ts";
import { bareLand } from "./land.ts";
import { give, must } from "./yards.ts";

const land = bareLand(64, 44, [[2, 1, "deadfall"]], [60, 40]);
const TOOL = F.item("tool");
const DEADFALL = F.item("deadfall");

/** A yard with every goal done, clocks unlocked both ways with `slots` slots, power past any draw, every tile lit, nothing to undo. */
function yard(slots = 1000): F.Yard {
  const y = F.create({ land, tier: 11, seed: 1 });
  y.open = { ...y.open, underclock: true, overclock: true, slots, depot: 1_000_000 };
  y.history = [];
  return y;
}
function lit(y: F.Yard): void {
  y.lit.fill(1);
  y.powered = true;
  F.changed(y);
}
/** A piece of a kind and grade at (x, z), facing east, told to make tools where it makes them: its own tile. */
function piece(y: F.Yard, kind: F.KindName, x: number, z: number, grade = 1): number {
  const did = F.build(y, F.kind(kind), x, z, 0, Infinity, { grade });
  if (!did.ok) throw new Error(did.why);
  if (F.makesThing(F.kind(kind), TOOL)) expect(F.setRecipe(y, x, z, TOOL)).toBeNull();
  return F.at(y, x, z);
}
const clockOf = (y: F.Yard, i: number): F.Clock | null => F.clockAt(y.holders, F.holderOf(y, F.pieceOf(y, i)));
/** Sets a clock by the command; says why not, or "done". */
function clocked(y: F.Yard, i: number, n: number, d: number): string {
  const did = give(y, { id: `c${y.tick}-${n}-${d}-${y.history.length}`, do: "clock", tiles: [i], n, d });
  return "refused" in did ? did.why : "done";
}

describe("a burner with a clock", () => {
  test("never gives power for fuel it has not burned, however its clock is changed", () => {
    const y = yard();
    const i = piece(y, "boiler", 10, 10);
    lit(y);
    const r = F.holderOf(y, i);
    F.put(y.holders, r, DEADFALL);
    const ticks = F.BURNS[F.BOILER]?.fuels[0]?.ticks ?? 0;
    // In sixths of a tick: given at the clock's share each tick it gave, burned from its one piece.
    let given = 0;
    for (let t = 0; t < 200; t++) {
      const [n, d] = t % 2 === 0 ? [1, 2] : [1, 3];
      clocked(y, i, n, d);
      const steady = wireOf(y).steady;
      F.step(y);
      if (y.supply > steady) given += (6 * n) / d;
      const left = (y.holders.fuel[r] ?? 0) * 6 - (6 * (y.holders.carry[r] ?? 0)) / (y.holders.den[r] || 1);
      const burned = (F.held(y.holders, r, DEADFALL) === 0 ? ticks * 6 : 0) - left;
      if (burned < given) throw new Error(`tick ${t}: gave ${given / 6} ticks' power, burned ${burned / 6}`);
    }
    expect(given).toBeGreaterThan(0);
  });
});

describe("a clocked piece with nothing to work on", () => {
  test("earns nothing: a breaker at 1/3 takes as many fed ticks to its first run after an empty tick as without", () => {
    const run = (empty: number): number => {
      const y = yard();
      const i = piece(y, "breaker", 10, 10, 1);
      lit(y);
      clocked(y, i, 1, 3);
      const r = F.holderOf(y, i);
      const from = F.MIX_OF[F.kind("breaker")]?.from ?? F.NONE;
      for (let t = 0; t < empty; t++) F.step(y);
      for (let fed = 1; fed < 1000; fed++) {
        while (F.held(y.holders, r, from) < 4) F.put(y.holders, r, from);
        F.step(y);
        if (y.holders.out[r] !== F.NONE) return fed;
      }
      return -1;
    };
    expect(run(1)).toBe(run(0));
    expect(run(7)).toBe(run(0));
  });
});

describe("a placement", () => {
  test("of a piece at 100% over one at 150% leaves it at 100%; of the same clock, leaves it and what it carries as they are", () => {
    const y = yard();
    const [a, b] = [piece(y, "bench", 10, 10), piece(y, "bench", 14, 10)];
    lit(y);
    expect(clocked(y, b, 3, 2)).toBe("done");
    must(y, { do: "copy", tiles: [a], turns: 0, x: 14, y: 10 });
    expect(clockOf(y, b)).toBeNull();
    // A boiler stood over by one at its own clock keeps its fuel and what it has burned of a tick.
    const c = piece(y, "boiler", 20, 10);
    lit(y);
    expect(clocked(y, c, 1, 3)).toBe("done");
    const r = F.holderOf(y, c);
    F.put(y.holders, r, DEADFALL);
    for (let t = 0; t < 4; t++) F.step(y);
    const was = [y.holders.fuel[r], y.holders.carry[r]];
    expect(was[1]).toBeGreaterThan(0);
    must(y, { do: "stand", pieces: [{ kind: "boiler", x: 20, y: 10, dir: 0, span: 0, clock: { n: 1, d: 3 } }] });
    expect([y.holders.fuel[r], y.holders.carry[r]]).toEqual(was);
  });

  test("of a plan of the whole yard leaves a piece standing as the plan has it as it is, what it carries too", () => {
    const y = yard();
    const c = piece(y, "boiler", 20, 10);
    lit(y);
    expect(clocked(y, c, 1, 3)).toBe("done");
    const r = F.holderOf(y, c);
    F.put(y.holders, r, DEADFALL);
    for (let t = 0; t < 4; t++) F.step(y);
    expect(F.saveYard(y, 0)).toBeNull();
    must(y, { do: "build", kind: "belt", x: 30, y: 10, dir: 0 });
    const was = [y.holders.fuel[r], y.holders.carry[r], y.holders.num[r], y.holders.den[r]];
    must(y, { do: "placeBlueprint", slot: 0, turns: 0, x: 0, y: 0 });
    const s = F.holderOf(y, c);
    expect([y.holders.fuel[s], y.holders.carry[s], y.holders.num[s], y.holders.den[s]]).toEqual(was);
  });
});

describe("overclock slots a yard uses past its own", () => {
  test("may stay, and be lowered, never raised: by the clock command, or by a placement", () => {
    const y = yard(3);
    const [a, b, c] = [piece(y, "bench", 10, 10), piece(y, "bench", 14, 10), piece(y, "bench", 18, 10)];
    lit(y);
    expect(clocked(y, a, 5, 2)).toBe("done");
    // What gave the yard its slots changed: it has none, and uses 3.
    y.open = { ...y.open, slots: 0 };
    expect(clocked(y, b, 3, 2)).toBe("That uses 1 overclock slot. The yard has 0 free");
    expect(clocked(y, a, 2, 1)).toBe("done");
    expect(F.slotsUsed(y)).toBe(2);
    expect(clocked(y, a, 5, 2)).toBe("That uses 3 overclock slots. The yard has 0 free");
    // Copied, the clock goes on only where slots are free: none are.
    must(y, { do: "copy", tiles: [a], turns: 0, x: 18, y: 10 });
    expect([clockOf(y, c), F.slotsUsed(y)]).toEqual([null, 2]);
    expect(clocked(y, a, 1, 1)).toBe("done");
    expect(F.slotsUsed(y)).toBe(0);
  });
});

describe("the power book", () => {
  test("adds up exactly past what 32 bits hold: grade III furnaces at 250%, as many as stand on 200 tiles by 200", () => {
    const y = F.create({ land: bareLand(200, 200, [], [198, 198]), tier: 11, seed: 1 });
    y.open = { ...y.open, underclock: true, overclock: true, slots: 1e9 };
    const furnace = F.kind("furnace");
    const tiles: number[] = [];
    for (let z = 0; z < 196; z++)
      for (let x = 0; x < 196; x++)
        if (F.build(y, furnace, x, z, 0, Infinity, { grade: 3 }).ok) tiles.push(F.at(y, x, z));
    lit(y);
    must(y, { do: "clock", tiles, n: 5, d: 2 });
    const each = F.drawOf(y, tiles[0] ?? 0);
    const drawn = F.powerSummary(y).draws.find((d) => d.kind === furnace);
    expect(drawn?.lit).toBe(tiles.length);
    expect(tiles.length * each).toBeGreaterThan(2 ** 31);
    expect(Math.round((drawn?.drawn ?? 0) * F.POWER)).toBe(tiles.length * each);
  }, 120_000);
});

/** A seeded number from 0 below 1 (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** The clocks random play sets: every denominator divides 600, the unit what is earned and done are counted in below. */
const CLOCKS = [
  [1, 100],
  [1, 3],
  [37, 40],
  [1, 1],
  [3, 2],
  [12, 5],
  [5, 2],
] as const;
/** The pieces random play runs: two machines (one standing in for nine), a mix, a gatherer and both burners. */
const KINDS = [
  ["assembler", 3, 20, 10],
  ["bench", 3, 20, 10],
  ["breaker", 3, 20, 10],
  ["gatherer", 4, 2, 1],
  ["boiler", 1, 20, 10],
  ["powerhouse", 1, 20, 10],
] as const;

describe("what a clocked piece carries, over random play", () => {
  test("is conserved: done never past earned, and short of it by less than a unit a clock change; fuel burned never short of power given; every reload the yard it was", () => {
    for (let run = 0; run < 240; run++) {
      const r = seeded(run + 1);
      const pick = (): readonly [number, number] => CLOCKS[Math.floor(r() * CLOCKS.length)] ?? [1, 1];
      const [kind, grade, x, z] = KINDS[run % KINDS.length] ?? KINDS[0];
      let y = yard();
      const i = piece(y, kind, x, z, grade);
      lit(y);
      const k = F.kind(kind);
      const burns = F.BURNS[k];
      const fuel = burns?.fuels[0];
      // Earned and done in 600ths of a unit of work (a half-tick, times the machines one stands in for), or of a tick of fuel.
      const rec = F.RECIPE[y.set[i] ?? F.NONE];
      const per = rec ? rec.work : (F.MIX_OF[k]?.work ?? F.GATHER_WORK[DEADFALL] ?? 0);
      const pace = (F.PACE[grade] ?? 0) * (rec ? F.timesOf(k, rec) : 1);
      let [earned, done, made, put, changes] = [0, 0, 0, 0, 0];
      const clockNow = (): readonly [number, number] => {
        const c = clockOf(y, i);
        return c ? [c.n, c.d] : [1, 1];
      };
      for (let t = 0; t < 300; t++) {
        const roll = r();
        const [n, d] = pick();
        const before = clockNow();
        if (roll < 0.05) clocked(y, i, n, d);
        else if (roll < 0.08)
          give(y, { id: `s${t}`, do: "stand", pieces: [{ kind, x, y: z, dir: 0, span: 0, grade, clock: { n, d } }] });
        else if (roll < 0.11 && y.history.length > 0) give(y, { id: `u${t}`, do: "undo", entry: y.history.at(-1)?.id });
        else if (roll < 0.14) {
          const back = F.decode(F.encode(y), y.land);
          if (!back || F.check(back) !== F.check(y))
            throw new Error(`run ${run} tick ${t}: does not read back as itself`);
          y = back;
          lit(y);
        }
        const after = clockNow();
        if (after[0] !== before[0] || after[1] !== before[1]) changes++;
        // Fed, its finished things taken: a working piece works every tick.
        const h = y.holders;
        const row = F.holderOf(y, i);
        if (burns && fuel)
          while (F.held(h, row, fuel.fuel) < 2) {
            F.put(h, row, fuel.fuel);
            put++;
          }
        else {
          // As many as it may hold (`BUFFER` recipes' worth, or its mix's), so that what it holds reads back as it is.
          rec?.from.forEach((part, p) => {
            while (F.held(h, row, part) < F.BUFFER * (rec.need[p] ?? 1) * F.timesOf(k, rec)) F.put(h, row, part);
          });
          const mix = F.MIX_OF[k];
          if (mix) while (F.held(h, row, mix.from) < mix.holds) F.put(h, row, mix.from);
          made += (h.out[row] === F.NONE ? 0 : 1) + (h.more[row] ?? 0);
          h.out[row] = F.NONE;
          h.more[row] = 0;
          h.also[row] = F.NONE;
        }
        // Every tile in reach again, as pylons would have it, where a command worked out where power reaches.
        if (!y.powered) lit(y);
        const steady = wireOf(y).steady;
        F.step(y);
        const s = y.holders.den[row] || 1;
        const carried = (600 * (y.holders.carry[row] ?? 0)) / s;
        if (burns && fuel) {
          if (y.supply > steady) earned += (600 * after[0]) / after[1];
          done =
            (put - F.held(y.holders, row, fuel.fuel)) * fuel.ticks * 600 - (y.holders.fuel[row] ?? 0) * 600 + carried;
          // Here `earned` is the power given, in ticks' worth, and `done` the fuel burned.
          if (done < earned)
            throw new Error(`run ${run} (${kind}) tick ${t}: burned ${done / 600}, gave ${earned / 600}`);
          if (done - earned >= 600 * (changes + 1))
            throw new Error(`run ${run} (${kind}) tick ${t}: burned ${done / 600} for ${earned / 600}`);
        } else {
          earned += (600 * pace * after[0]) / after[1];
          done = (made + (y.holders.out[row] === F.NONE ? 0 : 1) + (y.holders.more[row] ?? 0)) * per * 600;
          done += (y.holders.work[row] ?? 0) * 600 + carried;
          if (done > earned)
            throw new Error(`run ${run} (${kind}) tick ${t}: did ${done / 600}, earned ${earned / 600}`);
          if (earned - done >= 600 * (changes + 1))
            throw new Error(`run ${run} (${kind}) tick ${t}: did ${done / 600} of ${earned / 600}, ${changes} changes`);
        }
      }
    }
  }, 300_000);
});

describe("Undo", () => {
  test("never puts a clock back past the yard's slots: that clock stays as it is", () => {
    const y = yard(3);
    const a = piece(y, "bench", 10, 10);
    lit(y);
    expect(clocked(y, a, 5, 2)).toBe("done");
    // What gave the yard its slots went; the bench is set back to 100%, and the yard read back.
    y.open = { ...y.open, slots: 0 };
    expect(clocked(y, a, 1, 1)).toBe("done");
    const back = F.decode(F.encode(y), y.land);
    if (!back) throw new Error("does not read");
    // Read back, its goals give it slots again: still none, as what gave them went.
    back.open = { ...back.open, slots: 0 };
    must(back, { id: "u1", do: "undo", entry: back.history.at(-1)?.id });
    expect([F.slotsUsed(back), clockOf(back, a)]).toEqual([0, null]);
  });
});

describe("Undo of a moved overclock", () => {
  test("puts the yard back as it was where that fits its slots: the lowering first, then the raise", () => {
    const y = yard(1);
    const [a, b] = [piece(y, "bench", 10, 10), piece(y, "bench", 14, 10)];
    lit(y);
    expect(clocked(y, a, 3, 2)).toBe("done");
    expect(F.saveYard(y, 0)).toBeNull();
    // The plan, taken with A at 150%, is changed to B at 150% by hand and saved over; A is set back first.
    expect(clocked(y, a, 1, 1)).toBe("done");
    expect(clocked(y, b, 3, 2)).toBe("done");
    expect(F.saveYard(y, 1)).toBeNull();
    expect(clocked(y, b, 1, 1)).toBe("done");
    expect(clocked(y, a, 3, 2)).toBe("done");
    // One command sets A to 100% and B to 150%; Undo puts A at 150% and B at 100% again.
    must(y, { id: "p1", do: "placeBlueprint", slot: 1, turns: 0, x: 0, y: 0 });
    expect([clockOf(y, a), clockOf(y, b)]).toEqual([null, { n: 3, d: 2 }]);
    must(y, { id: "u1", do: "undo", entry: "p1" });
    expect([clockOf(y, a), clockOf(y, b), F.slotsUsed(y)]).toEqual([{ n: 3, d: 2 }, null, 1]);
  });
});

describe("a plan of the whole yard", () => {
  test("gives its clocks in its own order, to a piece standing or stood alike", () => {
    const y = yard(2);
    const [a, b] = [piece(y, "bench", 10, 10), piece(y, "bench", 14, 10)];
    lit(y);
    expect([clocked(y, a, 3, 2), clocked(y, b, 3, 2)]).toEqual(["done", "done"]);
    expect(F.saveYard(y, 0)).toBeNull();
    // One slot now; the first bench in the plan's order stands at 100%, the second is gone.
    y.open = { ...y.open, slots: 1 };
    expect(clocked(y, a, 1, 1)).toBe("done");
    must(y, { do: "remove", x: 14, y: 10 });
    must(y, { do: "placeBlueprint", slot: 0, turns: 0, x: 0, y: 0 });
    expect([clockOf(y, a), clockOf(y, b)]).toEqual([{ n: 3, d: 2 }, null]);
  });
});

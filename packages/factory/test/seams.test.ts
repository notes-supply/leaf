/**
 * Seams (`Land.rich`, `SEAMS`): a gatherer on a seam works at its ordinary pace, grade, clock and draw,
 * and each thing it finishes is one load, a thing that holds 20, 30 or 40 of what lies there. Loads are
 * ordinary things to everything that carries or holds them, and the unpacker opens them: it hands out
 * what they hold, up to 4 a tick onto a line, keeps what is left of an open one exactly, waits with
 * its front blocked and loses nothing. A load is worth what it holds: the depot takes one as all it holds. A
 * land that says no richness gathers as it always has.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { LOADS_WAITING } from "../src/kinds/unpacker.ts";
import { give, must } from "./yards.ts";

const TAR = F.item("tar");
const GROUND = F.GROUND.map((g) => F.item(g));
const SIZES = F.SEAM_SIZES;
/** The clocks: 1%, none (100%), 250%. */
const CLOCKS = [[1, 100], null, [5, 2]] as const;
type ClockAt = (typeof CLOCKS)[number];

/** A land as a record keeps it, so that a yard on it reads back by its id: `deposits` of tar, the depot at (`depotX`, 10). */
function recorded(deposits: readonly number[], depotX: number): F.Land {
  const [w, h] = [34, 20];
  const deposit = new Uint8Array(w * h).fill(F.NONE);
  for (const x of deposits) deposit[10 * w + x] = TAR;
  const text = F.landText({
    w,
    h,
    deposit,
    water: new Uint8Array(w * h),
    trunk: new Uint8Array(w * h),
    plot: new Uint8Array(w * h),
    plots: [{ id: "yard", name: "The Yard", why: "", price: 0, ring: 0, step: 0 }],
    depot: [depotX, 10],
  });
  const l = F.landFromRecord(text, new Bun.CryptoHasher("sha256").update(text).digest("hex"));
  if (!l) throw new Error("the land does not read back");
  return l;
}

/** A land of tar, its deposit at (`x`, 10) a seam of `size` (none: an ordinary deposit), the depot at (26, 10). */
function land(x: number, size: number | null): F.Land {
  const base = recorded([x], 26);
  if (size === null) return base;
  const rich = new Uint8Array(base.w * base.h).fill(1);
  rich[10 * base.w + x] = size;
  return { ...base, rich };
}
/** An outpost's land: bare, its house at (8, 10). */
const OUTPOST = recorded([], 8);

/**
 * A yard with every goal done, clocks open both ways and power past any it draws, reaching row 10 from
 * x = 10 by a pylon; and an empty outpost, with which the unpacker opens (`withDocks`).
 */
function yardOn(l: F.Land): F.Yard {
  const y = F.create({ land: l, tier: F.TIERS.length, seed: 1 });
  y.done = [...F.ALL_GOALS];
  F.reopen(y);
  F.addOutpost(y, OUTPOST, 1);
  y.open = { ...y.open, underclock: true, overclock: true, slots: 1000, depot: 10_000 };
  F.changed(y);
  const did = F.build(y, F.kind("pylon"), 18, 12, 0, Infinity, {});
  if (!did.ok) throw new Error(did.why);
  return y;
}
/** Every land a yard stands on, by its id: what reading it back asks for. */
const landsOf = (y: F.Yard): F.Lands => new Map([y, ...y.outposts].map((p) => [p.land.id ?? "", p.land]));

const build = (y: F.Yard, c: Record<string, unknown>): void => must(y, { do: "build", dir: 0, ...c });
const clockOn = (y: F.Yard, i: number, clock: ClockAt): void => {
  if (clock) must(y, { do: "clock", tiles: [i], n: clock[0], d: clock[1] });
};
/** What a holder has finished and holds ready (`out` and `more`). */
const ready = (y: F.Yard, r: number): number => (y.holders.out[r] === F.NONE ? 0 : 1) + (y.holders.more[r] ?? 0);
/** Takes away everything a holder has finished, as a front that takes all would, and says how many. */
function taken(y: F.Yard, r: number): number {
  const n = ready(y, r);
  y.holders.out[r] = F.NONE;
  y.holders.more[r] = 0;
  return n;
}
/** How many things a gatherer of a grade on a clock has finished after `t` ticks: its whole earned work over a thing's (deadfall's and tar's alike). */
function owed(grade: number, clock: ClockAt, t: number): number {
  const pace = F.PACE[grade] ?? 0;
  const earned = clock ? Math.floor((pace * clock[0] * t) / clock[1]) : pace * t;
  return Math.floor(earned / (F.GATHER_WORK[TAR] ?? 1));
}
/** How many tar one of a thing is: 1, a load of tar what it holds, anything else none. */
const asTar = (n: number): number => (n === TAR ? 1 : F.loadHolds(n)?.thing === TAR ? (F.loadHolds(n)?.n ?? 0) : 0);
/** Every tar in a yard, a load counted as what it holds: on tiles, held by every holder, delivered to the depot. */
function tarIn(y: F.Yard): number {
  let n = 0;
  for (let i = 0; i < y.kind.length; i++) n += asTar(y.item[i] ?? F.NONE);
  for (let r = 0; r < y.holders.size; r++) {
    for (const k of F.ALL_ITEMS) n += F.held(y.holders, r, k) * asTar(k);
    n += ready(y, r) * asTar(y.holders.out[r] ?? F.NONE);
  }
  for (const k of F.ALL_ITEMS) n += (y.depot[k] ?? 0) * asTar(k);
  return n;
}

describe("the seams table", () => {
  test("a load for each thing from the ground and each size, holding it, worth it, raw to nothing but a gatherer", () => {
    expect(GROUND.length).toBe(10);
    for (const thing of F.GROUND)
      for (const size of SIZES) {
        const n = F.item(F.SEAMS.loads[thing][size]);
        expect([F.seamLoad(F.item(thing), size), F.loadHolds(n), F.isLoad(n), F.isRaw(n)]).toEqual([
          n,
          { thing: F.item(thing), n: size },
          true,
          false,
        ]);
        // The depot pays for it what it pays for all it holds, at every tier.
        for (const tier of [1, 6]) expect(F.arrivalOf(n, tier)).toBe(size * F.arrivalOf(F.item(thing), tier));
        expect(F.ITEM_INFO[n]?.noAsk).toBe(true);
      }
    expect([F.ITEM_COUNT < F.NONE, F.KINDS.length < 255, F.seamLoad(TAR, 25), F.seamLoad(F.item("plank"), 20)]).toEqual(
      [true, true, null, null],
    );
    // No goal asks for a load.
    for (const g of F.GOALS) for (const n of F.ALL_ITEMS) if (F.isLoad(n)) expect(g.want[n] ?? 0).toBe(0);
  });
});

describe("a gatherer on a seam finishes a load where it would have finished a thing, exactly", () => {
  const cases = SIZES.flatMap((size) => [1, 2, 3, 4].flatMap((grade) => CLOCKS.map((c) => [size, grade, c] as const)));
  test.each(cases)(
    "a seam of %i, grade %i, clock %p: every tick of a minute, all it finished taken",
    (size, grade, clock) => {
      const y = yardOn(land(20, size));
      build(y, { kind: "gatherer", x: 20, y: 10, grade });
      const i = F.at(y, 20, 10);
      clockOn(y, i, clock);
      const r = F.holderOf(y, i);
      const load = F.seamLoad(TAR, size);
      let got = 0;
      for (let t = 1; t <= 600; t++) {
        F.step(y);
        if (y.holders.out[r] !== F.NONE && y.holders.out[r] !== load)
          throw new Error(`tick ${t}: finished ${y.holders.out[r]}`);
        got += taken(y, r);
        if (got !== owed(grade, clock, t)) throw new Error(`tick ${t}: ${got} loads, owed ${owed(grade, clock, t)}`);
      }
      // Its card's count is loads a minute, the same as an ordinary gatherer's things, and what that is in things.
      const flat = F.gathersAt(y.land, i, grade);
      expect([flat, F.inThings(load ?? F.NONE, flat)]).toEqual([F.gathers(TAR, grade), F.gathers(TAR, grade) * size]);
      const made = F.counts();
      F.flowAtFull(y, i, made, F.counts());
      expect(made[load ?? F.NONE]).toBe(flat);
    },
  );
});

/** A gatherer on a seam of tar at (17, 10), belts to an unpacker at (20, 10), belts of `front` grade on from its front to the depot. */
function line(size: number, grade: number, clock: ClockAt, front: number): F.Yard {
  const y = yardOn(land(17, size));
  build(y, { kind: "gatherer", x: 17, y: 10, grade });
  clockOn(y, F.at(y, 17, 10), clock);
  for (const x of [18, 19]) build(y, { kind: "belt", x, y: 10, grade: 9 });
  build(y, { kind: "unpacker", x: 20, y: 10 });
  for (let x = 22; x < 25; x++) build(y, { kind: "belt", x, y: 10, grade: front });
  y.history = [];
  return y;
}

describe("the unpacker", () => {
  test.each(CLOCKS.map((c) => [c] as const))(
    "free: every tar a gatherer of 20s at grade I and clock %p gathers is in the yard, every tick, and reaches the depot",
    (clock) => {
      const y = line(20, 1, clock, 9);
      for (let t = 1; t <= 1200; t++) {
        F.step(y);
        if (tarIn(y) !== owed(1, clock, t) * 20)
          throw new Error(`tick ${t}: ${tarIn(y)} tar, owed ${owed(1, clock, t) * 20}`);
      }
      // All but what is on its way: its last load or two.
      expect(owed(1, clock, 1200) * 20 - (y.depot[TAR] ?? 0)).toBeLessThan(60);
    },
  );

  test.each(SIZES)("fed loads of %i, it hands out 2,400 a minute onto a grade IX line", (size) => {
    const y = line(size, 4, [5, 2], 9);
    const before = y.depot[TAR] ?? 0;
    for (let t = 0; t < 1200; t++) F.step(y);
    const first = (y.depot[TAR] ?? 0) - before;
    for (let t = 0; t < 600; t++) F.step(y);
    const minute = (y.depot[TAR] ?? 0) - before - first;
    expect(minute).toBe(2400);
  });

  test.each(["running", "blocked", "no power", "out of reach"])(
    "the last 2 of a load and the first 2 of the next, %s",
    (state) => {
      const y = yardOn(recorded([], 26));
      const x = state === "out of reach" ? 2 : 20;
      build(y, { kind: "unpacker", x, y: 10 });
      for (let dx = 2; dx <= (state === "blocked" ? 3 : 4); dx++) {
        build(y, { kind: "belt", x: x + dx, y: 10, grade: 9 });
      }
      if (state === "no power") {
        y.open = { ...y.open, depot: 0 };
        F.changed(y);
      }
      const u = F.at(y, x, 10);
      const r = F.holderOf(y, u);
      const h = y.holders;
      h.out[r] = TAR;
      h.more[r] = 1;
      F.put(h, r, F.seamLoad(TAR, 30) ?? F.NONE);
      F.step(y);
      expect(tarIn(y)).toBe(32);
      const canOpen = state === "running" || state === "blocked";
      expect(h.count[r]).toBe(canOpen ? 0 : 1);
      expect(ready(y, r)).toBe(state === "running" ? 28 : state === "blocked" ? 30 : 0);
      const read = F.decode(F.encode(y), landsOf(y));
      if (!read) throw new Error("the unpacker did not read back");
      expect(tarIn(read)).toBe(32);
      if (state === "running") {
        for (let t = 0; t < 10; t++) {
          F.step(read);
          expect(tarIn(read)).toBe(32);
        }
        expect(read.depot[TAR]).toBe(32);
      }
    },
  );

  test("the last tar and the first scrap leave together and reach the depot once", () => {
    const y = yardOn(recorded([], 26));
    build(y, { kind: "unpacker", x: 20, y: 10 });
    for (let x = 22; x < 25; x++) build(y, { kind: "belt", x, y: 10, grade: 9 });
    const scrap = F.item("salvage");
    const r = F.holderOf(y, F.at(y, 20, 10));
    F.put(y.holders, r, F.seamLoad(TAR, 30) ?? F.NONE);
    for (let t = 0; t < 7; t++) F.step(y);
    expect(ready(y, r)).toBe(2);
    F.put(y.holders, r, F.seamLoad(scrap, 20) ?? F.NONE);
    F.step(y);
    expect([y.holders.out[r], ready(y, r)]).toEqual([scrap, 18]);
    for (let t = 0; t < 10; t++) F.step(y);
    expect([y.depot[TAR], y.depot[scrap]]).toEqual([30, 20]);
  });

  test("onto a machine, not a line, one a tick", () => {
    const y = yardOn(land(17, 40));
    build(y, { kind: "gatherer", x: 17, y: 10, grade: 4 });
    for (const x of [18, 19]) build(y, { kind: "belt", x, y: 10, grade: 9 });
    build(y, { kind: "unpacker", x: 20, y: 10 });
    build(y, { kind: "crate", x: 22, y: 10 });
    const crate = F.holderOf(y, F.at(y, 22, 10));
    for (let t = 0; t < 600; t++) F.step(y);
    const was = F.held(y.holders, crate, TAR) + ready(y, crate);
    for (let t = 0; t < 100; t++) F.step(y);
    expect(F.held(y.holders, crate, TAR) + ready(y, crate) - was).toBe(100);
  });

  test("blocked: it holds its open load and two waiting, the line backs up, the gatherer waits, and nothing is lost", () => {
    const y = yardOn(land(17, 30));
    build(y, { kind: "gatherer", x: 17, y: 10, grade: 4 });
    for (const x of [18, 19]) build(y, { kind: "belt", x, y: 10, grade: 9 });
    // Nothing stands ahead of it: its front never takes a thing.
    build(y, { kind: "unpacker", x: 20, y: 10 });
    const u = F.holderOf(y, F.at(y, 20, 10));
    let was = 0;
    for (let t = 0; t < 900; t++) {
      F.step(y);
      if (tarIn(y) < was) throw new Error(`tick ${t}: ${was - tarIn(y)} tar went missing`);
      was = tarIn(y);
    }
    const g = F.holderOf(y, F.at(y, 17, 10));
    expect([y.holders.count[u], y.holders.out[g] === F.seamLoad(TAR, 30)]).toEqual([LOADS_WAITING, true]);
    // Still, a minute on: nothing gathered, nothing lost.
    const still = tarIn(y);
    for (let t = 0; t < 600; t++) F.step(y);
    expect(tarIn(y)).toBe(still);
  });

  test("its loads come by cart from a seam at an outpost, every tar of them reaching the depot", () => {
    const home = yardOn(recorded([], 26));
    const outpost = home.outposts[0];
    if (!outpost) throw new Error("no outpost");
    expect(home.open.kinds[F.UNPACKER]).toBe(1);
    must(home, { do: "build", kind: "loading", x: 21, y: 10, dir: 0, site: 1 });
    build(home, { kind: "cartdock", x: 19, y: 10 });
    build(home, { kind: "unpacker", x: 20, y: 10 });
    for (let x = 22; x < 25; x++) build(home, { kind: "belt", x, y: 10, grade: 9 });
    expect(
      F.joinDocks(home, { from: 1, load: F.at(outpost, 21, 10), to: null, drop: F.at(home, 19, 10) }, 500),
    ).toBeNull();
    // Thirty loads of 20 waiting to go: 600 tar.
    const route = home.routes[0];
    if (!route) throw new Error("no route");
    for (let k = 0; k < 30; k++) F.push(route, F.WAITING, F.seamLoad(TAR, 20) ?? F.NONE);
    for (let t = 0; t < 9000; t++) F.step(home);
    expect(home.depot[TAR]).toBe(600);
  });
});

describe("an unpacker loses and doubles nothing", () => {
  test("clocked never, short of power, its front blocked, a plan of it over it, kept and read back: every tar of its loads reaches the depot, once", () => {
    let y = yardOn(recorded([], 26));
    build(y, { kind: "crate", x: 19, y: 10 });
    build(y, { kind: "unpacker", x: 20, y: 10 });
    for (let x = 22; x < 25; x++) build(y, { kind: "belt", x, y: 10, grade: 9 });
    const load = F.seamLoad(TAR, 40) ?? F.NONE;
    for (let k = 0; k < 12; k++) F.put(y.holders, F.holderOf(y, F.at(y, 19, 10)), load);
    const u = F.at(y, 20, 10);
    const said = (c: Record<string, unknown>): string => {
      const r = give(y, c);
      return "refused" in r ? r.why : "done";
    };
    // It has no clock to set, one at a time or with others.
    expect([
      said({ do: "clock", tiles: [u], n: 5, d: 2 }),
      said({ do: "clocks", tiles: [u], each: [{ n: 5, d: 2 }] }),
    ]).toEqual(["There is nothing here with a clock", "There is nothing here with a clock"]);
    let all = 480;
    const steps = (ticks: number): void => {
      for (let t = 0; t < ticks; t++) {
        F.step(y);
        if (tarIn(y) !== all) throw new Error(`tick ${y.tick}: ${tarIn(y)} tar of ${all}`);
      }
    };
    steps(25);
    // A plan of it set over it, as a copy is: it stays the piece it was, with what it holds, for nothing.
    const till = y.till;
    expect([said({ do: "copy", tiles: [u], turns: 0, x: 20, y: 10 }), y.till]).toEqual(["done", till]);
    // Short of power: some, then none (it opens nothing, and hands on what is open), then all again.
    for (const depot of [10, 0, 10_000]) {
      y.open = { ...y.open, depot };
      F.changed(y);
      steps(40);
    }
    // Its front taken up, with what rode it, and stood again.
    all -= asTar(y.item[F.at(y, 22, 10)] ?? F.NONE);
    must(y, { do: "remove", x: 22, y: 10 });
    steps(60);
    build(y, { kind: "belt", x: 22, y: 10, grade: 9 });
    const copy = F.decode(F.encode(y), landsOf(y));
    if (!copy) throw new Error("not read back");
    y = copy;
    steps(600);
    expect(y.depot[TAR]).toBe(all);
  });
});

describe("kept and read back with a load half open, it runs on as the yard kept", () => {
  test.each(SIZES)("loads of %i, gathered at grade IV and 250%, into a grade I line", (size) => {
    const y = line(size, 4, [5, 2], 1);
    const u = F.holderOf(y, F.at(y, 20, 10));
    for (
      let t = 0;
      t < 3000 && !(y.holders.out[u] !== F.NONE && (y.holders.more[u] ?? 0) > 0 && (y.holders.more[u] ?? 0) < size - 2);
      t++
    )
      F.step(y);
    const left = ready(y, u);
    expect(left > 1 && left < size).toBe(true);
    const copy = F.decode(F.encode(y), landsOf(y));
    if (!copy) throw new Error("not read back");
    const cu = F.holderOf(copy, F.at(copy, 20, 10));
    expect([copy.holders.out[cu], ready(copy, cu), copy.holders.count[cu]]).toEqual([TAR, left, y.holders.count[u]]);
    for (let t = 0; t < 900; t++) {
      F.step(y);
      F.step(copy);
      if (F.check(y) !== F.check(copy)) throw new Error(`parted ${t} ticks after the read-back`);
    }
    expect(F.encode(copy)).toBe(F.encode(y));
  });
});

describe("a load sold", () => {
  test("at a town, unasked, it pays what all it holds would there, half the depot's for each", () => {
    for (const size of SIZES) {
      const load = F.seamLoad(TAR, size) ?? F.NONE;
      for (const tier of [1, 6]) {
        const one = Math.floor(F.arrivalOf(TAR, tier) / 2);
        expect(F.townSells(load, tier)).toBe(size * one);
      }
    }
  });

  test("the depot takes one as all it holds: its Coins, its books, and toward the goal in hand that wants it", () => {
    const y = yardOn(land(20, null));
    const coal = F.item("coal");
    const g = F.goal("coal");
    y.hand = g;
    y.got[g] = F.countsOf({});
    const was = { sold: y.sold, till: y.till, depot: y.depot[coal] ?? 0 };
    F.deliver(y, F.seamLoad(coal, 40) ?? F.NONE, 1);
    const pays = 40 * F.arrivalOf(coal, y.open.tier);
    expect([y.sold - was.sold, y.till - was.till, (y.depot[coal] ?? 0) - was.depot, y.got[g]?.[coal]]).toEqual([
      pays,
      pays,
      40,
      40,
    ]);
  });
});

describe("a land that says no richness", () => {
  test("every tile gathers what lies there, and the unpacker is shut until an outpost is held", () => {
    expect(F.LAND.rich).toBeUndefined();
    const all = Array.from({ length: F.LAND.w * F.LAND.h }, (_, i) => i);
    expect(all.every((i) => F.gatheredAt(F.LAND, i) === F.LAND.deposit[i])).toBe(true);
    const y = F.create({ land: land(20, null), tier: F.TIERS.length, seed: 1 });
    y.done = [...F.ALL_GOALS];
    F.reopen(y);
    expect(y.open.kinds[F.UNPACKER]).toBe(0);
    // A richness that is no seam's size gathers as an ordinary deposit.
    expect(F.gatheredAt(land(20, 25), F.at(y, 20, 10))).toBe(TAR);
  });
});

describe("a gatherer held up by a loading dock with no route", () => {
  test("says the dock is not sending anywhere, not that there is no room, straight into it or down a line through a sorter", () => {
    for (const belts of [0, 3]) {
      const y = yardOn(land(17, 30));
      build(y, { kind: "gatherer", x: 17, y: 10, grade: 4 });
      for (let x = 18; x < 18 + belts; x++) build(y, { kind: x === 19 ? "sorter" : "belt", x, y: 10 });
      build(y, { kind: "loading", x: 18 + belts, y: 10 });
      for (let t = 0; t < 6000; t++) F.step(y);
      const said = F.status(y, F.at(y, 17, 10));
      expect([belts, said?.state, said?.line]).toEqual([
        belts,
        "blocked",
        "The loading dock is not sending anywhere: press Send to on it.",
      ]);
    }
  });
});

describe("an outpost's ground", () => {
  /** A land as a record keeps it: salvage seams of 20 at (4, 4) and (5, 4), an ordinary salvage tile at (10, 4), stone at (12, 4). */
  function outpostGround(): { readonly land: F.Land; readonly at: (x: number) => number } {
    const [w, h] = [34, 20];
    const at = (x: number): number => 4 * w + x;
    const deposit = new Uint8Array(w * h).fill(F.NONE);
    const rich = new Uint8Array(w * h);
    for (const x of [4, 5, 10]) deposit[at(x)] = F.item("salvage");
    for (const x of [4, 5]) rich[at(x)] = 20;
    deposit[at(12)] = F.item("stone");
    const text = F.landText({
      w,
      h,
      deposit,
      rich,
      water: new Uint8Array(w * h),
      trunk: new Uint8Array(w * h),
      plot: new Uint8Array(w * h),
      plots: [{ id: "yard", name: "The Yard", why: "", price: 0, ring: 0, step: 0 }],
      depot: [8, 10],
    });
    const land = F.landFromRecord(text, new Bun.CryptoHasher("sha256").update(text).digest("hex"));
    if (!land) throw new Error("the land does not read back");
    return { land, at };
  }

  test("every tile of a thing it has seams of is a seam: a bed of it by the house gathers loads, another thing gathers as ever", () => {
    // A member's Gatherer IV on an outpost's bed of salvage, laid before seams, made single salvage (13-12, #playtesting).
    const { land, at } = outpostGround();
    const load: number = F.seamLoad(F.item("salvage"), 20) ?? F.NONE;
    const stone: number = F.item("stone");
    expect([at(4), at(10), at(12)].map((i) => F.gatheredAt(land, i))).toEqual([load, load, stone]);
  });
});

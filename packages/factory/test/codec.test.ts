/**
 * Keeping a yard: `decode(encode(yard))` is the same yard with the same check; packed bytes that
 * are not pieces are refused whole, cut short at any byte or with a count no yard could have; what
 * today's rules would not have, read back, is clamped, carried or paid back (`saves.test.ts` has
 * the rest); and the check changes with every part of a yard but what it names as left out.
 */
import { describe, expect, test } from "bun:test";

import { type KeptPiece, keptPieces, packCells, packKept, unpackCells } from "../src/cells.ts";
import * as F from "../src/index.ts";
import { put } from "../src/yard.ts";
import { benchDesign } from "./designed.ts";
import { beforeReach } from "./goals.ts";
import { bareLand } from "./land.ts";
import { delivering, flatOut, generated, junctions, must } from "./yards.ts";

test("old island and project saves keep the yard and write a version readable before retirement", () => {
  const y = F.create({ tier: 11, seed: 1 });
  y.launches.ever.set([30, 0, 0, 0, 1]);
  y.launches.spent.set([3, 0, 0, 0, 1]);
  const text = F.encode(y);
  const sky = { flights: "orhbp", show: 1 };
  for (const fields of [
    { v: 39, sky },
    { v: 42, projects: { stages: {} }, sky },
    { v: F.LARGE_TOTALS, sky },
  ]) {
    const back = F.decode(JSON.stringify({ ...record(text), ...fields }), y.land);
    if (!back) throw Error("unreadable older yard");
    expect(F.encode(back)).toBe(text);
    expect(F.check(back)).toBe(F.check(y));
  }
});

test("the depot and its last seen totals survive past the old reader's limit", () => {
  const y = F.create({ tier: 9, seed: 1 });
  const n = F.item("rocket");
  y.depot[n] = 1e12 + 2;
  y.seen.depot[n] = 1e12 + 1;
  y.sold = 1e15 + 1000;
  y.paid = 1e15 + 2000;
  const text = F.encode(y);
  const back = F.decode(text);
  if (!back) throw new Error("could not read a busy depot");
  expect([back.depot[n], back.seen.depot[n], back.sold, back.paid]).toEqual([1e12 + 2, 1e12 + 1, y.sold, y.paid]);
  expect(F.encode(back)).toBe(text);
  expect(F.check(back)).toBe(F.check(y));
});

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
/** A kept yard as a record. */
function record(text: string): Rec {
  const raw: unknown = JSON.parse(text);
  if (!isRec(raw)) throw new Error("not a record");
  return raw;
}

/** Reads a yard back from what it keeps, and says it is the same yard, with the same check. */
function roundTrip(y: F.Yard): F.Yard {
  expect(packCells(y)).toEqual(packKept(keptPieces(y)));
  const back = F.decode(F.encode(y), y.land);
  if (!back) throw new Error("the yard did not read back");
  expect(F.check(back)).toBe(F.check(y));
  expect(F.encode(back)).toBe(F.encode(y));
  return back;
}

/** A generated yard run on, read back from what it keeps: everything worked out again. */
function running(ticks = 3000): F.Yard {
  const y = F.decode(F.encode(generated().y), generated().y.land);
  if (!y) throw new Error("the generated yard does not read back");
  for (let k = 0; k < ticks; k++) F.step(y);
  return y;
}

/** A whole number as the packed bytes write it, seven bits a byte, the lowest first. */
const varint = (v: number): number[] => (v < 128 ? [v] : [(v % 128) | 128, ...varint(Math.floor(v / 128))]);

/** A piece on tile 5 whose kind has its bits past four (`high`) in a part of their own (0x4000), as only a kind past 15 has. */
const wide = (high: number): number[] => [1, 5, F.SPLITTER | 128, 0x80, 0x80, 0x01, high];

/** A kept yard with its pieces' bytes put in place of its own. */
const withCells = (good: string, bytes: Uint8Array | readonly number[]): string =>
  JSON.stringify({ ...record(good), cells: F.toBase64(Uint8Array.from(bytes)) });

test("version 50 opens joined Mills and their blueprint as separate Mills with their own goods and work", () => {
  const land = bareLand(16, 12, [], [8, 6]);
  const saved = {
    ...record(F.encode(F.create({ land, seed: 39, tier: 4 }))),
    v: 50,
    cells: "AiKi2igBAAIHBgYBALLGYAEAAwYGBAI=",
    blueprints: ["AgAAUgEGAgEA0wQGAg=="],
  };
  const y = F.decode(JSON.stringify(saved), land);
  if (!y) throw new Error("could not open the Mills");
  const plank = F.item("plank");
  const mill = { kind: F.MILL, recipe: plank };
  expect(keptPieces(y)).toEqual([
    { ...mill, tile: F.at(y, 2, 2), dir: 2, free: true, held: [[F.DEADFALL, 2]], making: plank, work: 7 },
    { ...mill, tile: F.at(y, 3, 2), dir: 3, grade: 2, held: [[F.DEADFALL, 3]], out: plank },
  ]);
  expect(F.blueprintAt(y, 0, 0, 2, 2)).toEqual([
    { ...mill, x: 2, y: 2, dir: 2, span: 0 },
    { ...mill, x: 3, y: 2, dir: 3, span: 0, grade: 2 },
  ]);
  expect(record(F.encode(roundTrip(y))).v).toBe(50);
  expect(F.FACTORY.command({ do: "joinMachines", tick: y.tick, x: 2, y: 2, on: true })).toBeNull();
});

test("packed pieces keep zero-valued numbers and omit false flags", () => {
  const bare = { tile: 2, kind: F.BELT, dir: 0 };
  const pieces: KeptPiece[] = [
    bare,
    {
      tile: 9,
      kind: 17,
      dir: 2,
      held: [],
      out: 0,
      work: 0,
      making: 0,
      turn: 0,
      recipe: 0,
      closed: true,
      fuel: 0,
      free: true,
      tint: 0,
      ways: 0,
      grade: 2,
      also: 0,
      more: 0,
      mix: 0,
      clock: { n: 2, d: 3 },
      carry: 1,
      shares: 0,
      dealt: 0,
    },
    { tile: 20, kind: F.BELT, dir: 3 },
  ];
  const bytes = packKept(pieces);
  expect(packKept([{ ...bare, closed: false, free: false }, ...pieces.slice(1)])).toEqual(bytes);
  expect(unpackCells(bytes, 21)).toEqual(pieces);
});

describe("decode(encode(yard))", () => {
  test("is the same yard, with the same check: new, generated, running, and delivering", () => {
    roundTrip(F.create({ seed: 3 }));
    roundTrip(generated().y);
    const y = running();
    roundTrip(y);
    for (let k = 0; k < 500; k++) F.step(y);
    roundTrip(y);
    roundTrip(delivering());
  }, 30_000);

  test("the page's view leaves the seed out and keeps the letter and the blueprints; a visitor is given the same", () => {
    const y = running(100);
    expect(F.saveBlueprint(y, 0, F.within(y, 0, 0, 20, 20))).toBeNull();
    const ctx = { now: y.at + 9e6, player: { id: "p", guest: false }, seed: 1, room: 0, awards: [], postcards: {} };
    const page = F.decode(F.FACTORY.view(y, ctx).yard, y.land);
    expect(page?.seed).toBeNull();
    expect(page?.blueprints[0]).not.toBeNull();
    // A visitor's copy does the owner's commands as Leaf tells it them, a blueprint set down among them.
    expect(F.FACTORY.visit?.(y, ctx)).toEqual(F.FACTORY.view(y, ctx));
  });
});

describe("a yard kept before the rules stopped counting a pace", () => {
  test("reads back without it: the same yard, with the same check, and it is not kept again", () => {
    const y = delivering();
    const kept = record(F.encode(y));
    expect("pace" in kept).toBe(false);
    const old = JSON.stringify({ ...kept, pace: { ticks: 412, warm: 0, made: { plank: 31, deadfall: 12 } } });
    const back = F.decode(old, y.land);
    if (!back) throw new Error("the older yard did not read back");
    expect(F.check(back)).toBe(F.check(y));
    expect(F.encode(back)).toBe(F.encode(y));
  });
});

/** A line of grade II belt from a crate into the depot through a splitter, a sorter and a joiner, all three at grade I, and a blueprint of it; nothing past version 10 known. */
function line(): F.Yard {
  const y = beforeReach(F.create({ land: bareLand(13, 9, [], [9, 4]), tier: 4, seed: 1 }));
  must(y, { do: "build", kind: "crate", x: 1, y: 4, dir: 0 });
  for (const [x, kind] of [
    [2, "belt"],
    [3, "splitter"],
    [4, "sorter"],
    [5, "joiner"],
    [6, "belt"],
    [7, "belt"],
  ] as const)
    must(y, { do: "build", kind, x, y: 4, dir: 0, ...(kind === "belt" ? { grade: 2 } : {}) });
  must(y, { do: "saveBlueprint", slot: 0, tiles: F.within(y, 2, 4, 7, 4) });
  return y;
}
/**
 * What version 6 kept of a yard: this version's record of it, with its splitters, joiners and
 * sorters at grade I, which this version keeps as that one kept them, with no grade.
 */
const asKept = (y: F.Yard): string => JSON.stringify({ ...record(F.encode(y)), v: 6 });
/** The grades of the pieces along the line. */
const lineGrades = (y: F.Yard): number[] => [2, 3, 4, 5, 6, 7].map((x) => y.grade[F.at(y, x, 4)] ?? 0);

describe("a yard kept before splitters, joiners and sorters had grades", () => {
  test("reads each in the yard back at the highest grade the yard may build, for nothing, so its line carries what its belts carry", () => {
    const y = line();
    expect(lineGrades(y)).toEqual([2, 1, 1, 1, 2, 2]);
    const back = F.decode(asKept(y), y.land);
    if (!back) throw new Error("the older yard did not read back");
    expect(F.highest(back.open, F.BELT)).toBe(3);
    expect(lineGrades(back)).toEqual([2, 3, 3, 3, 2, 2]);
    expect([back.till, back.paid]).toEqual([y.till, y.paid]);
    // Kept again before items sit at sub-8th 24ths, it stays version 9, and reads back as itself.
    expect(record(F.encode(back)).v).toBe(F.PLACED);
    roundTrip(back);
    expect(flatOut(back, 1, 4)).toBe(F.carried(2));
    // This version keeps a splitter of grade I as grade I.
    expect(lineGrades(roundTrip(y))).toEqual([2, 1, 1, 1, 2, 2]);
  });

  test("with grade V belts unlocked, at grade V; and one kept in a blueprint at the grade of the belts kept with it", () => {
    const y = line();
    // Brass fittings needs Geared lines, research done before it.
    y.done.push(F.goal("gearedlines"));
    F.reopen(y);
    for (const node of ["brassfittings"]) {
      must(y, { do: "take", node });
      const g = y.hand;
      if (g === -1) throw new Error("nothing is in hand");
      for (const n of F.ALL_ITEMS) F.deliver(y, n, (F.GOALS[g]?.want[n] ?? 0) - (y.got[g]?.[n] ?? 0));
    }
    const back = F.decode(asKept(y), y.land);
    expect(back && lineGrades(back)).toEqual([2, 5, 5, 5, 2, 2]);
    expect(
      back &&
        F.piecesOf(back.blueprints[0]?.pieces ?? new Uint16Array()).map((p) => [F.kindName(p.kind), p.grade ?? 1]),
    ).toEqual([
      ["belt", 2],
      ["splitter", 2],
      ["sorter", 2],
      ["joiner", 2],
      ["belt", 2],
      ["belt", 2],
    ]);
  });
});

describe("decode refuses whole", () => {
  test("anything that is not a kept yard of this version", () => {
    const good = F.encode(F.create({ seed: 1 }));
    const rec = record(good);
    for (const bad of [
      "",
      "not json",
      "[]",
      JSON.stringify({ ...rec, v: F.SORT_PASS + 1 }),
      JSON.stringify({ ...rec, v: 5 }),
      JSON.stringify({ ...rec, cells: undefined }),
      JSON.stringify({ ...rec, cells: "!!!!" }),
      JSON.stringify({ ...rec, cells: "A=AA" }),
      JSON.stringify({ ...rec, cells: "A\u0141==" }),
      JSON.stringify({ ...rec, tick: -1 }),
      JSON.stringify({ ...rec, tick: 1.5 }),
      JSON.stringify({ ...rec, plots: "yard" }),
    ])
      expect(F.decode(bad)).toBeNull();
    expect(F.decode(good)).not.toBeNull();
  });

  test("pieces' bytes cut short at any byte, or with a byte left over", () => {
    const y = delivering();
    const good = F.encode(y);
    const bytes = F.fromBase64(String(record(good).cells));
    if (!bytes) throw new Error("the kept yard has no pieces' bytes");
    // Holdings, work and things carried, so every kind of part is cut through somewhere.
    expect(y.holders.size).toBeGreaterThan(0);
    expect(bytes.length).toBeGreaterThan(40);
    for (let cut = 0; cut < bytes.length; cut++) expect(F.decode(withCells(good, bytes.subarray(0, cut)))).toBeNull();
    expect(F.decode(withCells(good, [...bytes, 0]))).toBeNull();
    expect(F.decode(withCells(good, bytes))).not.toBeNull();
  });

  test("a count no yard could have: more pieces than tiles, pairs short of the count; what today's tables allow is no part of the shape", () => {
    const good = F.encode(F.create({ seed: 1 }));
    // One crate on tile 5 holding `kinds` things, `many` of each, with as many pairs as `given` says.
    const crate = (kinds: number, given = kinds, many = 1): number[] => [
      1,
      5,
      F.CRATE | 128,
      2,
      ...varint(kinds),
      ...Array.from({ length: given }, (_, n) => [n, ...varint(many)]).flat(),
    ];
    expect(F.decode(withCells(good, crate(F.ITEM_COUNT)))).not.toBeNull();
    // More of one than a crate holds today reads (and is clamped). A thing today's tables do not have is
    // a newer Leaf's: not read here, never with it let go.
    expect(F.decode(withCells(good, crate(148)))).toBeNull();
    expect(F.keptLater(withCells(good, crate(148)))).toBe(true);
    expect(F.decode(withCells(good, crate(F.ITEM_COUNT + 1, F.ITEM_COUNT)))).toBeNull();
    expect(F.decode(withCells(good, crate(1, 1, F.CRATE_MOST)))).not.toBeNull();
    expect(F.decode(withCells(good, crate(1, 1, F.CRATE_MOST + 1)))).not.toBeNull();
    // A tunnel's way-in mouth passing under as many tiles as any tunnel may, under one more, and a far mouth one more back.
    const tunnel = (span: number): number[] => [
      1,
      5,
      F.TUNNEL | 128,
      ...varint(128),
      span + 8,
      ...Array<number>(Math.max(0, span) * 2).fill(0),
    ];
    expect(F.decode(withCells(good, tunnel(F.SPAN_MOST)))).not.toBeNull();
    // Longer than tunnels go today, from either mouth: a newer Leaf's, not read here.
    for (const span of [F.SPAN_MOST + 1, -(F.SPAN_MOST + 1)])
      expect([F.decode(withCells(good, tunnel(span))), F.keptLater(withCells(good, tunnel(span)))]).toEqual([
        null,
        true,
      ]);
    // More pieces than the land has tiles.
    expect(F.decode(withCells(good, varint(F.LAND.w * F.LAND.h + 1)))).toBeNull();
  });

  test("a part no reader here knows, on a piece, is a newer Leaf's: never broken bytes, and never read with it let go", () => {
    const good = F.encode(F.create({ seed: 1 }));
    // The lowest bit; the one past the highest this Leaf keeps, as a newer Leaf keeps a part after
    // them all; and one no Leaf has ever kept. What follows each is past reading.
    for (const bit of [1, 0x800000, 0x1000000, 2 ** 40]) {
      const text = withCells(good, [1, 5, F.BELT | 128, ...varint(bit), 7, 7, 7]);
      expect([bit, F.decode(text), F.keptLater(text)]).toEqual([bit, null, true]);
    }
    // Cut short before its parts are said, the bytes are broken.
    const short = withCells(good, [1, 5, F.BELT | 128]);
    expect([F.decode(short), F.keptLater(short)]).toEqual([null, false]);
  });

  test("a kind's bits past four that are none, which is broken; or more than four, a kind no Leaf here has: a newer Leaf's", () => {
    const kinds = (high: number) => {
      const read = unpackCells(Uint8Array.from(wide(high)), 100);
      return Array.isArray(read) ? read.map((p) => p.kind) : read;
    };
    expect([kinds(1), kinds(15), kinds(16), kinds(0)]).toEqual([
      [F.SPLITTER | 16],
      [F.SPLITTER | 240],
      [F.SPLITTER | 256],
      null,
    ]);
    const good = F.encode(F.create({ seed: 1 }));
    expect([F.decode(withCells(good, wide(0))), F.keptLater(withCells(good, wide(0)))]).toEqual([null, false]);
    expect([F.decode(withCells(good, wide(16))), F.keptLater(withCells(good, wide(16)))]).toEqual([null, true]);
  });
});

test("a full crate reads in item order, keeping the last valid count even from an unordered save", () => {
  const y = line();
  const tile = F.at(y, 1, 4);
  const a = F.item("tool");
  const b = F.item("plank");
  const first = Math.min(a, b);
  const next = Math.max(a, b);
  const room = y.open.crate;
  const read = (held: NonNullable<KeptPiece["held"]>) => {
    const cells = packKept([{ tile, kind: F.CRATE, dir: 0, held }]);
    const back = F.decode(withCells(F.encode(y), cells), y.land);
    if (!back) throw new Error("the crate did not read back");
    const r = F.holderOf(back, tile);
    expect([F.held(back.holders, r, first), F.held(back.holders, r, next)]).toEqual([3, room - 3]);
    return F.encode(back);
  };
  expect(
    read([
      [next, room],
      [first, 1],
      [first, 3],
      [first, 0],
    ]),
  ).toBe(
    read([
      [first, 3],
      [next, room],
    ]),
  );
});

describe("what today's rules would not have, read back", () => {
  test("a piece where it may not stand is paid back, a plot today's tier does not sell is carried, an order out of its sequence is let go", () => {
    const y = delivering();
    const good = F.encode(y);
    // A gatherer on the first tile, which has no deposit and is not the yard's land; and one on
    // the yard's own ground with no deposit under it.
    F.place(y, 0, F.GATHERER, 0);
    const bare = F.at(y, 17, 19);
    F.place(y, bare, F.GATHERER, 0);
    y.plots.push(F.plotOn(F.LAND, "pond"));
    const want = F.counts();
    for (const name of ["plank", "gear", "tool"] as const) want[F.item(name)] = 1;
    y.board.push({ id: 99, title: "x", from: "y", line: "", want, pay: 5, filled: F.counts(), starts: 0 });
    const back = F.decode(F.encode(y));
    if (!back) throw new Error("the yard does not read");
    expect([back.kind[0], back.kind[bare]]).toEqual([F.NONE, F.NONE]);
    expect(back.till).toBe(y.till + 2 * F.price(F.GATHERER, 1) * F.MILLI);
    expect(back.plots).toContain(F.plotOn(F.LAND, "pond"));
    // Its id is past the count of orders ever hung: no order of the yard's.
    expect(back.board.some((o) => o.id === 99)).toBe(false);
    expect(record(F.encode(back)).cells).toBe(record(good).cells);
  });

  test("a setting the yard may not make is let go; a colour and a blueprint without Paint and blueprints are carried", () => {
    const y = F.create({ land: bareLand(13, 9, [], [9, 4]), tier: 4, seed: 1 });
    must(y, { do: "build", kind: "mill", x: 2, y: 2, dir: 0 });
    must(y, { do: "recipe", x: 2, y: 2, item: "oil" });
    must(y, { do: "build", kind: "belt", x: 3, y: 2, dir: 0 });
    must(y, { do: "paint", x: 3, y: 2, tint: 4 });
    must(y, { do: "saveBlueprint", slot: 0, tiles: F.within(y, 2, 2, 3, 2) });
    const rec = record(F.encode(y));
    const done = Array.isArray(rec.done) ? rec.done.filter((id) => id !== "oilpress" && id !== "signs") : [];
    const back = F.decode(JSON.stringify({ ...rec, done }), y.land);
    if (!back) throw new Error("the yard does not read back");
    expect([back.kind[F.at(back, 2, 2)], back.set[F.at(back, 2, 2)], back.tint[F.at(back, 3, 2)]]).toEqual([
      F.MILL,
      F.NONE,
      4,
    ]);
    expect(back.blueprints[0]).toEqual(y.blueprints[0]);
    expect(F.decode(F.encode(y), y.land)?.blueprints[0]).not.toBeNull();
  });
});

describe("work is kept only toward what is being made", () => {
  test("a mill's work on lamp oil read back without the oil press goes with the oil, never toward a plank; a gatherer's past one gather is dropped", () => {
    const y = F.create({ land: bareLand(13, 9, [[6, 6, "deadfall"]], [9, 4]), tier: 4, seed: 1 });
    must(y, { do: "build", kind: "mill", x: 6, y: 4, dir: 2 });
    must(y, { do: "build", kind: "gatherer", x: 6, y: 6, dir: 2 });
    const mill = F.at(y, 6, 4);
    const m = y.row[mill] ?? -1;
    F.put(y.holders, m, F.item("resin"));
    for (let k = 0; k < 10; k++) F.step(y);
    expect([y.holders.making[m], y.holders.work[m]]).toEqual([F.item("oil"), 20]);
    // A plank's deadfall arrives while the oil is pressed.
    F.put(y.holders, m, F.item("deadfall"));
    const rec = record(F.encode(y));
    const done = Array.isArray(rec.done) ? rec.done.filter((id) => id !== "oilpress") : [];
    const back = F.decode(JSON.stringify({ ...rec, done }), y.land);
    if (!back) throw new Error("the yard does not read back");
    const r = back.row[mill] ?? -1;
    expect([back.holders.making[r], back.holders.work[r], F.held(back.holders, r, F.item("deadfall"))]).toEqual([
      F.NONE,
      0,
      1,
    ]);
    for (let k = 0; k < 11; k++) F.step(back);
    expect(back.holders.out[r]).toBe(F.NONE);
    F.step(back);
    expect(back.holders.out[r]).toBe(F.item("plank"));
    // A gatherer kept with one gather's work or more.
    const g = y.row[F.at(y, 6, 6)] ?? -1;
    for (const [work, kept] of [
      [F.WORK.gather - 1, F.WORK.gather - 1],
      [F.WORK.gather, 0],
    ] as const) {
      y.holders.out[g] = F.NONE;
      y.holders.work[g] = work;
      const read = F.decode(F.encode(y), y.land);
      expect(read?.holders.work[read.row[F.at(read, 6, 6)] ?? -1]).toBe(kept);
    }
  });
});

/** What the check leaves out, by path: everything else in a yard must change the check when it changes. */
const LEFT_OUT = new Set([
  // Only Leaf holds and moves them: the seed and the orders ever hung, its clock's moment, the letter.
  "seed",
  "serial",
  "at",
  "away",
  // News no screen has taken yet, the yard the last command was done in (for its echo), and the count
  // of changes a screen keys what it works out on.
  "news",
  "acted",
  "rev",
  // Shared by every yard on it, and never kept.
  "land",
  // What Leaf tells the yard of the world's roads as it opens it, never kept: a page with no map of the world has none.
  "towns.ways",
  "towns.names",
  // What each town's order wants, as Leaf told it: the check mixes in only which order it is (`n`).
  "towns.orders.0.want",
  "towns.orders.0.cap",
  "towns.orders.0.last",
  // Worked out again from the rest: what is open, power, the plumbing, idle notes.
  "open",
  "lit",
  "powered",
  "wire",
  "supply",
  "demand",
  "holders.idle",
  // Worked out from the research gone with smog it names, which is mixed in, at the depot's price as the yard is read.
  "retired.owed",
  // A clock's numerator and what it carries: mixed in with its denominator where a piece has a clock, and 0 where none has.
  "holders.num",
  "holders.carry",
  // Read only by a screen, and never kept: the recipe a machine last began.
  "holders.last",
  // Which row of a side table holds a piece's parts: reading a yard back may change it.
  "row",
  // How often each tile has been cleared, for Undo within a command: reading a yard back stands every piece anew.
  "made",
  // Where a tile's piece of more than one tile stands: worked out from that tile's kind and way, which are mixed in.
  "part",
  // A blueprint's name: a visitor is given none, and holds its copy to Leaf's check (`printname.ts`).
  "blueprints.0.name",
  "factoryPlans.0.name",
  // A floor layout is always whole and the back pointer to its shell is rebuilt from the grid.
  "factoryPlans.0.print.whole",
  "inside",
  // Both stacks are mixed in as bytes. The rest of an entry can be read from them.
  ...["history", "redo"].flatMap((stack) => ["id", "span", "top", "hop", "grade"].map((key) => `${stack}.0.${key}`)),
  "holders.size",
  "holders.tile",
  "tunnels.size",
  "tunnels.tile",
  // Which yard it is and its home: none for a home, whose outposts are each mixed in after it, by site (`outposts.test.ts` holds an outpost's parts to it).
  "site",
  "home",
  "outposts",
  // Each route's ends, length, carts and every thing on it are mixed in (`mixRoutes`), held by `routes.test.ts`: a route has typed rings this test cannot add to.
  "routes",
  // A design's measure on its way: mixed in only once it lands, as an order hung counts only from its tick (`designs.ts`).
  "landing",
]);

/** Every part of a yard that holds a value, as a path; an order on the board stands for all of them. */
function partsOf(v: unknown, path: string, out: string[]): string[] {
  if (LEFT_OUT.has(path)) return out;
  if (isRec(v) && !ArrayBuffer.isView(v))
    for (const [k, part] of Object.entries(v)) partsOf(part, path ? `${path}.${k}` : k, out);
  else if (Array.isArray(v) && isRec(v[0])) partsOf(v[0], `${path}.0`, out);
  else out.push(path);
  return out;
}

/**
 * Changes one part of a yard, by its path: a tile's part on a tile where something stands, a side
 * table's on its first row. Gives back what puts it as it was.
 */
function change(y: F.Yard, path: string): () => void {
  // Change a live stack, including a non-leading stack on a wide row.
  if (path === "holders.mixed" || path === "holders.mixed.0") {
    const row = y.holders.mixed.find((m, r) => m && (y.holders.kinds[r] ?? 0) > 1);
    if (!row) throw Error("No mixed crate");
    const i = row.findLastIndex((n, k) => n > 0 && k < F.ITEM_COUNT);
    const count = row[i] ?? 0;
    row[i] = count + 1;
    return () => void (row[i] = count);
  }
  const keys = path.split(".");
  const key = keys.pop() ?? "";
  const parent: unknown = keys.reduce<unknown>((o, k) => Reflect.get(Object(o), k), y);
  const v: unknown = Reflect.get(Object(parent), key);
  const back = () => void Reflect.set(Object(parent), key, v);
  // An array the length of the map is a tile's part: changed where a piece stands.
  const tiles = y.kind.length;
  const at = (a: { readonly length: number }): number =>
    a.length === tiles ? y.kind.findIndex((k) => k !== F.NONE && k !== F.DEPOT) : 0;
  if (typeof v === "number") Reflect.set(Object(parent), key, v + 1);
  else if (typeof v === "string") Reflect.set(Object(parent), key, `${v}!`);
  else if (typeof v === "boolean" || v === null) Reflect.set(Object(parent), key, !v);
  else if (
    v instanceof Float64Array ||
    v instanceof Uint8Array ||
    v instanceof Int8Array ||
    v instanceof Uint16Array ||
    v instanceof Int32Array ||
    v instanceof Uint32Array
  ) {
    const i = path === "holders.stock" ? v.findIndex((n) => !!n) : at(v);
    const was = v[i] ?? 0;
    v[i] = v instanceof Float64Array ? was + 1 : was ^ 1;
    return () => void (v[i] = was);
  }
  // An empty place for a blueprint: given one.
  else if (Array.isArray(v) && v[0] === null) {
    v[0] = { pieces: Uint8Array.of(1), whole: false };
    return () => void (v[0] = null);
  } else if (Array.isArray(v)) {
    v.push(v[0] ?? 0);
    return () => void v.pop();
  } else throw new Error(`${path}: nothing to change`);
  return back;
}

/** A plot being cleared, given something, and a plot cleared, added to a copy of a yard, and then whatever `more` adds. */
const and =
  (more: (c: F.Yard) => void = () => {}) =>
  (c: F.Yard): void => {
    const want = F.countsOf({ lantern: 600, pipe: 900 });
    c.clearing = { plot: F.plotOn(F.LAND, "workings"), start: "a-2", want, filled: F.countsOf({ pipe: 3 }) };
    c.cleared = [F.plotOn(F.LAND, "flats")];
    c.begun = 2;
    more(c);
  };

/**
 * The parts of a yard that change without the check changing, `add` having first added to a copy
 * whatever it adds: one copy, each part changed in turn and put back, and the copy's check the same
 * at the end as at the start (so no part was put back wrong, which would hide another).
 */
function unmixed(y: F.Yard, add: (copy: F.Yard) => void = () => {}): string[] {
  const c = F.decode(F.encode(y), y.land);
  if (!c) throw new Error("the yard does not read back");
  add(c);
  const before = F.check(c);
  const found = partsOf(c, "", []).filter((path) => {
    const back = change(c, path);
    const same = F.check(c) === before;
    back();
    return same;
  });
  expect(F.check(c)).toBe(before);
  return found;
}

describe("the check", () => {
  test("tells apart two yards that differ by one thing on one belt, 40 times in 40", () => {
    const y = running();
    const sum = F.check(y);
    const belts = [...y.kind.keys()].filter((i) => y.kind[i] === F.BELT);
    let told = 0;
    for (let k = 0; k < 40; k++) {
      const copy = F.decode(F.encode(y), y.land);
      if (!copy) throw new Error("no copy");
      const i = belts[(k * 7919) % belts.length] ?? 0;
      copy.item[i] = copy.item[i] === F.NONE ? F.item("plank") : F.NONE;
      if (F.check(copy) !== sum) told++;
    }
    expect(told).toBe(40);
  });

  test("mixes in the high halves of wide counters", () => {
    const y = delivering();
    for (const part of ["tick", "bank", "till"] as const) {
      const other = F.decode(F.encode(y), y.land);
      if (!other) throw new Error("no copy");
      other[part] += 2 ** 32;
      expect(F.check(other)).not.toBe(F.check(y));
    }
  });

  test("tells apart two yards whose standing orders want the same and pay differently", () => {
    const y = delivering();
    const other = F.decode(F.encode(y));
    if (!other) throw new Error("no copy");
    other.board = other.board.map((o, k) => (k === 0 ? { ...o, pay: o.pay + 5 } : o));
    expect(F.check(other)).not.toBe(F.check(y));
  });

  test("changes with every part of a yard but those it names as left out, and finds a part added without being mixed in", () => {
    // A small yard of every kind of meeting of lines (the generated yard has the same 153 parts, at
    // fifty times the cost of making), a blueprint saved, run on.
    const y = junctions();
    const [cx, cz] = y.land.depot;
    expect(F.saveBlueprint(y, 1, F.within(y, cx - 8, cz - 6, cx + 2, cz + 6))).toBeNull();
    for (let k = 0; k < 3000; k++) F.step(y);
    // Both stacks have an entry to change.
    must(y, { do: "undo", entry: y.history.at(-1)?.id });
    expect([
      y.holders.size > 0,
      y.tunnels.size > 0,
      y.board.length > 0,
      y.blueprints.some((b) => b),
      y.history.length > 0,
      y.redo.length > 0,
    ]).toEqual([true, true, true, true, true, true]);
    // A gift to a town's order.
    y.gifts = [{ town: 1, n: 2, gave: F.untally({ pipe: 3 }, 9) }];
    // What it has sold to a town's building.
    y.built = [{ town: 1, sold: F.untally({ hull: 3 }, 9) }];
    // And a town's order, as Leaf tells it.
    const want = F.untally({ pipe: 40 }, 99);
    y.towns = {
      names: ["Saltby"],
      ways: [900],
      orders: [{ n: 2, want, cap: want.map((n) => Math.ceil(n / 4)), last: [] }],
    };
    const crate = F.holderOf(y, y.kind.indexOf(F.CRATE));
    put(y.holders, crate, F.item("plank"));
    put(y.holders, crate, F.item("tool"));
    // And a Study whose switch takes any goods (`Holders.goods`), mixed only where one is on.
    const spot = [...y.kind.keys()].find(
      (i) => y.kind[i] === F.NONE && F.refusal(y, F.STUDY, i % y.land.w, Math.floor(i / y.land.w), Infinity) === null,
    );
    if (spot === undefined) throw new Error("no room for a Study");
    const [sx, sz] = [spot % y.land.w, Math.floor(spot / y.land.w)];
    expect(F.setDown(y, F.STUDY, sx, sz, 0, 1e9).ok).toBe(true);
    y.holders.goods[F.holderOf(y, F.at(y, sx, sz))] = 1;
    // And a design kept (`designs.ts`).
    y.designs = [benchDesign()];
    y.designsMade = 1;
    y.factorySerial = 1;
    y.factoryPlans = [
      {
        id: 1,
        name: "West run",
        walls: true,
        kind: F.FACTORY1,
        version: 2,
        print: F.printOf([{ kind: F.BELT, x: 1, y: 7, span: 0, dir: 0 }], true),
      },
    ];
    // And a plot being cleared, given something, and a plot cleared, as a yard past tier 4's commission has them (`and`).
    expect(unmixed(y, and())).toEqual([]);
    expect(
      unmixed(
        y,
        and((c) => Object.assign(c, { glow: 3 })),
      ),
    ).toEqual(["glow"]);
    expect(
      unmixed(
        y,
        and((c) => Object.assign(c.holders, { heat: new Uint8Array(c.holders.tile.length) })),
      ),
    ).toEqual(["holders.heat"]);
    expect(
      unmixed(
        y,
        and((c) => (c.board = c.board.map((o) => ({ ...o, tip: 2 })))),
      ),
    ).toEqual(["board.0.tip"]);
  });
});

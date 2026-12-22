/**
 * The wire from the page's side. What the page writes for an act, Leaf reads back as the same act,
 * for every kind of act (and, in `play.test.ts`, for every act the random player makes); and what
 * Leaf really sends (a view, a command's notes, the answer to a batch, made by `FACTORY` itself)
 * the page reads back as the yard, the news and the orders they were made from.
 */
import { describe, expect, test } from "bun:test";

import type { Ctx } from "@sequoia-leaf/core";

import { NAMED_MOST, tilesOffWire, tilesOnWire } from "../src/fields.ts";
import * as F from "../src/index.ts";
import { bareLand } from "./land.ts";
import { near, xy } from "./near.ts";
import { delivering, must } from "./yards.ts";

/** The byte a crate told to hold at most 16 keeps, as a piece on the wire has it. */
const SIXTEEN = ((): F.Item => {
  const b = F.byteOfSize(16);
  if (b === null || !F.isItem(b)) throw new Error("16 is kept as no byte");
  return b;
})();

const ctx = (now: number): Ctx => ({
  now,
  player: { id: "p", guest: false },
  seed: 9,
  room: 1e9,
  awards: [],
  postcards: {},
});
const at0 = 1_800_000_000_000;
/** A command as the wire has it, read as Leaf reads it, at tick 7. */
const readAt7 = (c: Record<string, unknown>): F.Command | null => F.readCommand({ ...c, tick: 7 });
/** Tiles read back as Leaf reads them: through JSON. */
const back = (tiles: readonly number[]): unknown => tilesOffWire(JSON.parse(JSON.stringify(tilesOnWire(tiles))));
/** An act read back as Leaf reads it: through JSON, with its tick. */
const readBack = (a: F.Act, tick = 7): F.Command | null =>
  F.readCommand(JSON.parse(JSON.stringify({ ...F.writeAct(a), tick })));

describe("what the page writes for an act", () => {
  const leg: F.Leg = { tunnel: false, x: 3, y: 4, dir: 1, grade: 1 };
  const acts: F.Act[] = [
    { do: "build", kind: F.MILL, x: 20, y: 15, dir: 2, grade: 1 },
    { do: "build", kind: F.GATHERER, x: 1, y: 2, dir: 3, grade: 2 },
    { do: "build", kind: F.SORTER, x: 3, y: 2, dir: 1, grade: 1, right: true },
    { do: "build", kind: F.SORTER, x: 3, y: 2, dir: 1, grade: 1, right: false },
    { do: "build", kind: F.MILL, x: 20, y: 15, dir: 2, grade: 1, clock: { n: 3, d: 8 } },
    { do: "lay", legs: [leg, { tunnel: true, x: 4, y: 4, dir: 0, span: 2, grade: 2 }] },
    { do: "lay", legs: [leg], turn: { x: 3, y: 3, dir: 1 } },
    {
      do: "stand",
      pieces: [
        { kind: F.BENCH, x: 1, y: 1, dir: 0, span: 0, recipe: F.item("tool"), grade: 3 },
        { kind: F.BENCH, x: 9, y: 1, dir: 0, span: 0, clock: { n: 1, d: 3 } },
        { kind: F.CRATE, x: 2, y: 1, dir: 1, span: 0, open: false },
        { kind: F.CRATE, x: 8, y: 1, dir: 0, span: 0, recipe: SIXTEEN },
        { kind: F.SPLITTER, x: 3, y: 1, dir: 2, span: 0, tint: 4, shut: 5, first: 1 },
        { kind: F.SPLITTER, x: 6, y: 1, dir: 0, span: 0, shut: 1, ins: 4, first: 1 },
        { kind: F.SORTER, x: 4, y: 1, dir: 3, span: 0, recipe: F.item("plank") },
        { kind: F.SORTER, x: 5, y: 1, dir: 0, span: 0, first: 2 },
        { kind: F.SORTER, x: 7, y: 1, dir: 0, span: 0, first: 2, ins: F.ALL_BUT, recipe: F.item("brick") },
      ],
    },
    { do: "placeBlueprint", slot: 1, turns: 3, x: 9, y: 8 },
    { do: "move", tiles: [1, 2, 300], turns: 2, x: 5, y: 6 },
    { do: "copy", tiles: [1, 2, 300], turns: 1, x: 5, y: 6 },
    { do: "remove", x: 0, y: 35 },
    { do: "clear", tiles: [10, 11] },
    { do: "clearLine", x: 4, y: 5 },
    { do: "upgrade", tiles: [12], price: 40 },
    { do: "upgrade", tiles: [12], raise: { kind: F.BELT, from: 3, grade: 4 }, price: 32 },
    { do: "saveBlueprint", slot: 0, tiles: [13, 14] },
    { do: "saveBlueprint", slot: 0, tiles: [13, 14], name: "Iron line" },
    { do: "saveYard", slot: 1 },
    { do: "saveInterior", tall: false, layout: [{ kind: F.BELT, x: 2, y: 2, dir: 0, span: 0 }] },
    { do: "saveDesign", tiles: [13, 14] },
    { do: "forgetDesign", design: 3 },
    { do: "build", kind: F.FACTORY2, x: 8, y: 1, dir: 0, grade: 1, design: 2, version: 3, price: 8_192_000_000 },
    { do: "saveFactory", name: "Iron line", version: 3, update: [1, 5], price: 44 },
    { do: "fitFactory", factory: 7, plan: 2, version: 3, price: -4 },
    { do: "forgetFactory", plan: 2, version: 3 },
    { do: "build", kind: F.BOX, x: 6, y: 7, dir: 0, grade: 1, design: 3 },
    { do: "swapBox", x: 6, y: 7, design: 4 },
    { do: "saveYard", slot: 1, name: "The whole yard" },
    { do: "pasteBlueprint", slot: 3, code: "wb1.BwAAAA" },
    { do: "deleteBlueprint", slot: 2 },
    { do: "namePrint", slot: 2, name: "Glass works" },
    { do: "namePrint", slot: 2, name: "" },
    { do: "turn", dir: 3, x: 47, y: 0 },
    { do: "clock", tiles: [12, 13], n: 5, d: 2 },
    {
      do: "clocks",
      tiles: [12, 13],
      each: [
        { n: 5, d: 2 },
        { n: 2, d: 3 },
      ],
    },
    { do: "paint", tint: 6, x: 2, y: 2 },
    { do: "paint", tint: 0, x: 2, y: 2 },
    { do: "paint", tint: 3, x: 2, y: 2, onto: "0h5c3g4e0o0y-1" },
    { do: "recipe", item: F.item("gear"), x: 4, y: 5 },
    { do: "recipe", item: null, x: 4, y: 5 },
    { do: "sort", item: F.item("pot"), x: 4, y: 5 },
    { do: "side", right: true, x: 4, y: 5 },
    { do: "side", right: false, x: 4, y: 5 },
    { do: "sortBut", but: true, x: 4, y: 5 },
    { do: "sortBut", but: false, x: 4, y: 5 },
    { do: "sortPass", pass: true, x: 4, y: 5 },
    { do: "sortPass", pass: false, x: 4, y: 5 },
    { do: "hop", reach: 2, x: 4, y: 5 },
    { do: "hop", item: F.DEADFALL, x: 4, y: 5 },
    { do: "hop", item: null, x: 4, y: 5 },
    { do: "build", kind: F.LEAPFROG, grade: 1, dir: 0, reach: 3, item: F.DEADFALL, x: 4, y: 5 },
    { do: "tipOut", item: null, x: 4, y: 5 },
    { do: "tipOut", item: F.DEADFALL, x: 4, y: 5 },
    { do: "crate", open: false, x: 6, y: 7 },
    { do: "crateHolds", most: 64, x: 6, y: 7 },
    { do: "crateHolds", most: null, x: 6, y: 7 },
    { do: "frontInputs", on: true, x: 4, y: 5 },
    { do: "studyGoods", on: true, x: 6, y: 7 },
    { do: "way", way: 2, open: true, x: 6, y: 7 },
    { do: "first", way: 1, x: 6, y: 7 },
    { do: "first", way: null, x: 6, y: 7 },
    { do: "wayIn", way: 2, on: true, x: 6, y: 7 },
    { do: "wayIn", way: 0, on: false, x: 6, y: 7 },
    { do: "shares", each: [1, 5, 0], spill: true, x: 6, y: 7 },
    { do: "shares", each: null, spill: false, x: 6, y: 7 },
    { do: "clearQueue", plots: ["workings", "ridge"] },
    { do: "clearQueue", plots: [] },
    { do: "mouth", dir: 0, open: true, x: 6, y: 7 },
    { do: "mouth", dir: 3, open: false, x: 6, y: 7 },
    { do: "buyPlot", plot: "meadow", price: 300 },
    { do: "clearPlot", plot: "workings" },
    { do: "handClearing", plot: "workings", start: "a-3" },
    { do: "stopClearing", plot: "workings", start: "a-3" },
    { do: "fell", x: 22, y: 33, price: 1000 },
    { do: "take", node: F.goal("crates") },
    { do: "queue", node: F.goal("signs") },
    { do: "unqueue", node: F.goal("culvert") },
    { do: "study", research: F.goal("oilpress") },
    { do: "unstudy", research: F.goal("workshop") },
    { do: "swap", order: 12 },
    { do: "handOver", order: 3 },
    { do: "handOver", order: 3, auto: true },
    { do: "boardBack", back: 1 },
    { do: "boardBack", back: 0 },
    { do: "raiseTrack", track: 3, from: 0 },
    { do: "raiseTrack", track: 2, from: 9 },
    { do: "fundStage", stage: "keel", price: 12_000_000 },
    { do: "openDeck", deck: 0x7fff_fff0 },
    { do: "send", town: 1, x: 4, y: 5 },
    { do: "townPickup", town: 1, n: 1, send: true },
    { do: "townPickup", town: 1, n: 1, send: false },
    { do: "dispatch", town: 1, item: F.item("glass"), order: 4, price: 500, x: 4, y: 5 },
    { do: "dispatch", town: 2, item: F.item("varnish"), order: null, price: 0, x: 4, y: 5 },
    { do: "join", x: 4, y: 5, to: null, drop: { x: 9, y: 2 } },
    { do: "join", x: 4, y: 5, to: 52_001, drop: { x: 0, y: 0 } },
    { do: "queueAtDock", route: 0 },
    { do: "changeDock", route: 0, drop: { x: 9, y: 2 }, swap: null },
    { do: "changeDock", route: 1, drop: { x: 8, y: 0 }, swap: 0 },
    { do: "cart", route: 0, price: 2_000 },
    { do: "cart", route: 0, price: 8_630, count: 4 },
    { do: "collect" },
    { do: "undo", entry: "" },
    { do: "undo", entry: "0h5c3g4e0o0y-2" },
    { do: "redo", entry: "" },
    { do: "redo", entry: "0h5c3g4e0o0y-3" },
  ];

  test("reads back off the wire as the same act, for every kind of act", () => {
    const kinds = new Set<string>(acts.map((a) => a.do));
    expect([...Object.keys(F.REFUSED), "collect"].filter((k) => !kinds.has(k))).toEqual([]);
    for (const a of acts) expect(readBack(a)).toEqual({ ...a, tick: 7 });
    // With the id the page sends it under, which names what Undo would undo; an id Leaf would not take is no command.
    const named = F.writeCommand({ do: "turn", dir: 1, x: 2, y: 3, tick: 7, id: "0h5c3g4e0o0y-3" });
    expect(F.readCommand(JSON.parse(JSON.stringify(named)))).toEqual({
      do: "turn",
      dir: 1,
      x: 2,
      y: 3,
      tick: 7,
      id: "0h5c3g4e0o0y-3",
    });
    for (const id of ["x".repeat(65), "two words", 7]) expect(F.readCommand({ ...named, id })).toBeNull();
  });

  test("for a hand-over the page sent by itself is marked, read only as true or false; Leaf counts a marked one as a chore", () => {
    expect(F.writeAct({ do: "handOver", order: 3, auto: true })).toEqual({ do: "handOver", order: 3, auto: true });
    // False is as not said, and is not written back; a mark of anything else is no command.
    expect(readAt7({ do: "handOver", order: 3, auto: false })).toEqual({ do: "handOver", order: 3, tick: 7 });
    for (const auto of ["true", 1, 0, null, {}, []]) expect(readAt7({ do: "handOver", order: 3, auto })).toBeNull();
    // A chore is what the page sends by itself: the collecting, and a hand-over marked so. One the
    // member pressed is not, nor is a mark on a command that takes none.
    const chore = (c: Record<string, unknown>): boolean => {
      const command = readAt7(c);
      if (!command) throw new Error(`${JSON.stringify(c)} does not read`);
      return F.FACTORY.chore?.(command) === true;
    };
    expect(
      [
        { do: "handOver", order: 3, auto: true },
        { do: "handOver", order: 3 },
        { do: "handOver", order: 3, auto: false },
        { do: "collect" },
        { do: "swap", order: 3, auto: true },
      ].map(chore),
    ).toEqual([true, false, false, true, false]);
  });

  test("for a run of belt is a leg's kind, where, which way, how far under and its grade, and nothing else", () => {
    const wired = F.writeAct({ do: "lay", legs: [leg, { tunnel: true, x: 4, y: 4, dir: 0, span: 2, grade: 2 }] });
    expect(wired).toEqual({
      do: "lay",
      legs: [
        { kind: "belt", x: 3, y: 4, dir: 1, span: 0 },
        { kind: "tunnel", x: 4, y: 4, dir: 0, span: 2, grade: 2 },
      ],
    });
    // A belt that says it passes under is no leg, nor is any other kind.
    for (const bad of [
      { kind: "belt", span: 1 },
      { kind: "mill", span: 0 },
    ])
      expect(F.readLeg({ x: 1, y: 1, dir: 0, ...bad })).toBeNull();
  });

  test("for a run of belt holds a span only on a tunnel's leg: as the router finds the legs, and as they are read", () => {
    const y = F.create({ seed: 2, tier: 2 });
    // A wall of belts down the yard's own plot (its twelve rows), so the router goes under it by tunnel and on by belt.
    for (let dz = -6; dz < 6; dz++) F.build(y, F.BELT, ...xy(-2, dz), 1, Infinity);
    const legs = F.route(y, xy(-4, -5), xy(2, -5)) ?? [];
    expect(legs.some((l) => l.tunnel) && legs.some((l) => !l.tunnel)).toBe(true);
    for (const l of legs) expect("span" in l).toBe(l.tunnel);
    expect(F.readLeg({ kind: "belt", x: 1, y: 1, dir: 0, span: 0 })).toEqual({
      tunnel: false,
      x: 1,
      y: 1,
      dir: 0,
      grade: 1,
    });
    expect(F.readLeg({ kind: "tunnel", x: 1, y: 1, dir: 0, span: 2 })).toEqual({
      tunnel: true,
      x: 1,
      y: 1,
      dir: 0,
      grade: 1,
      span: 2,
    });
  });

  test("for a run of belt that ends on clear ground points its last belt on the way it came, or, beside the depot, into it", () => {
    const y = F.create({ seed: 2, tier: 2 });
    const [mx, my] = y.land.depot;
    // Up a column clear of the depot: the last belt goes on up.
    expect(F.route(y, [mx - 4, my + 3], [mx - 4, my - 1])?.at(-1)).toMatchObject({ x: mx - 4, y: my - 1, dir: 3 });
    // Along the row over the depot, to the tile over its middle: the last belt turns down into it.
    expect(F.route(y, [mx - 4, my - 2], [mx, my - 2])?.at(-1)).toMatchObject({ x: mx, y: my - 2, dir: 1 });
  });

  test("for a run of belt does the same to the page's copy as to Leaf's yard, whatever its legs carry beside what a leg is", () => {
    const page = F.create({ seed: 2, tier: 2 });
    const leaf = F.decode(F.encode(page));
    if (!leaf) throw new Error("the yard does not read back");
    const legs = F.route(page, xy(-4, -3), page.land.depot) ?? [];
    // A colour, a recipe and a shut way on every leg, as a page holding pieces might pass them.
    const a: F.Act = {
      do: "lay",
      legs: legs.map((l) => Object.assign({}, l, { tint: 3, recipe: F.item("plank"), shut: 2 })),
    };
    expect("refused" in F.play(page, { ...a, tick: page.tick })).toBe(false);
    const read = readBack(a, leaf.tick);
    expect(read && "refused" in F.play(leaf, read)).toBe(false);
    expect([F.check(page), F.encode(page)]).toEqual([F.check(leaf), F.encode(leaf)]);
    expect(page.tint[F.at(page, ...xy(-4, -3))]).toBe(0);
  });

  test("for tiles is every tile in its order, in few bytes: rising ones as a bitmap where shorter, others as runs", () => {
    const each = [[], [5], [5, 5], [7, 6], [300, 2, 1], [1, 2, 3, 9, 10], [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20]];
    for (const tiles of [...each, [F.TILES - 2, F.TILES - 1]]) expect(back(tiles)).toEqual(tiles);
    // A run is a tile and minus how many follow it; a bitmap is the first tile and a bit for each from it.
    expect(tilesOnWire([300, 301, 302, 7])).toEqual([300, -2, 7]);
    expect(tilesOnWire([0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20])).toBe("0:VVUV");
    // One number a tile, as a page before these rules wrote them, reads as it is.
    expect(tilesOffWire([10, 11, 300])).toEqual([10, 11, 300]);
  });

  test("for tiles reads nothing that is not tiles, nor more of them than Leaf would look through", () => {
    const tooMany = `0:${F.toBase64(new Uint8Array(NAMED_MOST / 8 + 1).fill(255))}`;
    for (const bad of [[-1], [3, -1, -1], [F.TILES - 1, -1], [1.5], ["1"], [0, -NAMED_MOST], {}, "x:AA==", "1:A"])
      expect(tilesOffWire(bad)).toBeNull();
    for (const bad of ["1:AA==:2", `${F.TILES}:AQ==`, tooMany]) expect(tilesOffWire(bad)).toBeNull();
    expect(tilesOffWire([0, -(NAMED_MOST - 1)])).toHaveLength(NAMED_MOST);
  });

  test("for a whole yard's Remove is one command Leaf reads: 3,500 belts in lines, read back the same, and all taken away", () => {
    const y = F.create({ land: bareLand(144, 108, [], [140, 4]), tier: 4, seed: 1 });
    y.spare.fill(0);
    for (let x = 2; x < 72; x += 2) for (let z = 2; z < 102; z++) F.build(y, F.BELT, x, z, 1, Infinity);
    const tiles = F.within(y, 0, 0, y.land.w - 1, y.land.h - 1);
    const a: F.Act = { do: "clear", tiles };
    // One number a tile was more than the 16 KiB Leaf reads; with the room the kit keeps round a command (`fitsBody`), it fits.
    expect([tiles.length, JSON.stringify(tiles).length > 16 * 1024]).toEqual([3500, true]);
    expect(JSON.stringify(F.writeAct(a)).length + 512).toBeLessThan(16 * 1024);
    const read = readBack(a, y.tick);
    expect(read).toEqual({ ...a, tick: y.tick });
    expect(read && "refused" in F.play(y, read)).toBe(false);
    expect(y.kind.filter((k) => k === F.BELT)).toHaveLength(0);
  });

  test("names every thing, kind, plot and goal, and holds no number for one", () => {
    const wired = acts.map((a) => JSON.stringify(F.writeAct(a)));
    expect(wired[0]).toBe('{"do":"build","kind":"mill","x":20,"y":15,"dir":2}');
    expect(wired.find((w) => w.includes("buyPlot"))).toBe('{"do":"buyPlot","plot":"meadow","price":300}');
    expect(wired.find((w) => w.includes("take"))).toBe('{"do":"take","node":"crates"}');
    expect(wired.find((w) => w.includes('"bench"'))).toContain('"recipe":"tool"');
  });
});

/** A yard of tier 3 with two crates on the yard's own plot, both kept as a blueprint. */
function priced(): { y: F.Yard; crates: number[] } {
  const y = F.create({ seed: 2, tier: 3 });
  must(y, { do: "build", kind: "crate", ...near(-6, -5), dir: 0 });
  must(y, { do: "build", kind: "crate", ...near(-5, -5), dir: 0 });
  const crates = [F.at(y, ...xy(-6, -5)), F.at(y, ...xy(-5, -5))];
  must(y, { do: "saveBlueprint", slot: 0, tiles: crates });
  return { y, crates };
}
/** An act played as the page plays it: at the yard's tick, with the purse. */
const play = (y: F.Yard, a: F.Act, purse: number): ReturnType<typeof F.play> =>
  F.play(y, { ...a, tick: y.tick }, purse);

describe("a command played with the purse, as the page plays it", () => {
  test("refuses whatever costs more than the purse and the till's whole Coins, with the rules' own sentence, and changes nothing", () => {
    const { y, crates } = priced();
    const crate = F.priceAt(y, F.kind("crate"), ...xy(-4, -3));
    expect(crate).toBeGreaterThan(0);
    // Past the twelve belts to hand, a run's belts cost.
    const legs: F.Leg[] = Array.from({ length: 14 }, (_, k) => ({
      tunnel: false,
      ...near(-7 + k, 3),
      dir: 0,
      grade: 1,
    }));
    const cases: [F.Act, string][] = [
      [{ do: "build", kind: F.kind("crate"), ...near(-4, -3), dir: 0, grade: 1 }, "Not enough Coins"],
      [{ do: "lay", legs }, `Not enough Coins: ${F.priceOf(y, legs.map(F.legPiece))} short`],
      [{ do: "copy", tiles: crates, turns: 0, ...near(-6, -3) }, `Not enough Coins: ${2 * crate} short`],
      [{ do: "placeBlueprint", slot: 0, turns: 0, ...near(-6, -2) }, `Not enough Coins: ${2 * crate} short`],
      [
        {
          do: "stand",
          pieces: [
            { kind: F.kind("crate"), ...near(-4, -2), dir: 0, span: 0 },
            { kind: F.kind("crate"), ...near(-3, -2), dir: 0, span: 0 },
          ],
        },
        `Not enough Coins: ${2 * crate} short`,
      ],
      [{ do: "buyPlot", plot: "meadow", price: 300 }, "Not enough Coins"],
    ];
    const kept = F.encode(y);
    for (const [a, why] of cases) {
      expect(play(y, a, 0)).toMatchObject({ why });
      expect(F.encode(y)).toBe(kept);
      const leaf = priced().y;
      expect(F.applyWithPurse(leaf, { ...a, tick: leaf.tick }, ctx(leaf.at), 0)).toMatchObject({
        refused: "not_enough_coins",
      });
      expect([F.check(leaf), F.encode(leaf)]).toEqual([F.check(y), kept]);
    }
  });

  test("Leaf lets a price use the retired research paid with it, once, rounded up", () => {
    const { y } = priced();
    const price = F.priceAt(y, F.kind("crate"), ...xy(-4, -3));
    const build = { do: "build", kind: F.kind("crate"), ...near(-4, -3), dir: 0, grade: 1, tick: y.tick } as const;
    y.retired = { done: ["cleanground"], got: {}, owed: F.MILLI + 1 };
    const before = [F.check(y), F.encode(y)];
    expect(F.applyWithPurse(y, build, ctx(y.at), price - 3)).toMatchObject({ refused: "not_enough_coins" });
    expect([F.check(y), F.encode(y)]).toEqual(before);
    expect(F.applyWithPurse(y, build, ctx(y.at), price - 2)).toMatchObject({
      coins: [{ amount: 2, free: true }, { amount: -price }],
    });
    expect(y.retired.owed).toBe(0);
  });

  test("counts the till's whole Coins, which a command that costs pays in first", () => {
    const { y } = priced();
    const crate = F.priceAt(y, F.kind("crate"), ...xy(-4, -3));
    const build: F.Act = { do: "build", kind: F.kind("crate"), ...near(-4, -3), dir: 0, grade: 1 };
    y.till = 1.5 * F.MILLI;
    expect(play(y, build, crate - 2)).toMatchObject({ why: "Not enough Coins" });
    const did = play(y, build, crate - 1);
    if ("refused" in did) throw new Error(did.why);
    expect(did.coins?.map((c) => c.amount)).toEqual([1, -crate]);
  });
});

describe("what Leaf sends the page, read back", () => {
  test("the view is the yard as Leaf keeps it, without its seed, at Leaf's tick", () => {
    const y = delivering();
    y.at = at0;
    const sent: unknown = JSON.parse(JSON.stringify(F.FACTORY.view(y, ctx(at0 + 5000))));
    const view = F.readView(sent);
    expect(view?.clock).toBe(y.tick + 50);
    const copy = F.decode(view?.yard);
    expect(copy?.seed).toBeNull();
    expect(copy && F.check(copy)).toBe(F.check(y));
    expect(F.readView({ yard: 3, clock: 1 })).toBeNull();
  });

  test("a command's notes are the yard's news: a node finished, an order filled and one handed over", () => {
    const y = F.create({ seed: 4 });
    y.at = at0;
    F.deliver(y, F.item("plank"), 12);
    const did = F.FACTORY.apply(y, { do: "collect", tick: y.tick }, ctx(at0 + 5000));
    if ("refused" in did) throw new Error(did.refused);
    const notes = F.readNotes(JSON.parse(JSON.stringify(did.notes)));
    expect(notes).toEqual([{ kind: "done", goal: "planks", title: "Planks for the Treasury", pay: 80 }]);

    const board = delivering(5);
    board.hand = -1;
    board.at = at0;
    const first = board.board[0];
    if (!first) throw new Error("no board");
    for (const n of F.ALL_ITEMS) if ((first.want[n] ?? 0) > 0) F.deliver(board, n, first.want[n] ?? 0);
    const handed = F.FACTORY.apply(board, { do: "handOver", order: first.id, tick: board.tick }, ctx(at0));
    if ("refused" in handed) throw new Error(handed.refused);
    expect(F.readNotes(JSON.parse(JSON.stringify(handed.notes)))).toEqual([
      { kind: "filled", id: first.id, title: first.title, pay: first.pay },
      { kind: "standing", id: first.id, title: first.title, pay: first.pay },
    ]);
    expect(F.readNotes([{ kind: "done", goal: "nap", title: "", pay: 1 }])).toBeNull();
  });

  test("a line cleared says how many things were on it, and on how many carriers", () => {
    const y = delivering(5);
    y.at = at0;
    const line = F.beltLine(y, F.at(y, ...xy(-4, -3)));
    const load = F.loadOf(y, line);
    const did = F.FACTORY.apply(y, { do: "clearLine", ...near(-4, -3), tick: y.tick }, ctx(at0));
    if ("refused" in did) throw new Error(did.refused);
    expect(F.readNotes(JSON.parse(JSON.stringify(did.notes)))).toEqual([{ kind: "cleared", ...load }]);
    expect(load.items).toBeGreaterThan(0);
    expect(load.carriers).toBe(line.length);
    expect(F.readNotes([{ kind: "cleared", items: -1, carriers: 3 }])).toBeNull();
    expect(F.readNotes([{ kind: "cleared", items: 2 }])).toBeNull();
  });

  test("the answer to a batch is Leaf's clock, the yard's tick and check, and the orders hung in the last minute, as the yard holds them", () => {
    const y = delivering(3);
    y.at = at0;
    must(y, { do: "swap", order: y.board[0]?.id ?? -1 });
    const sent: unknown = JSON.parse(JSON.stringify(F.FACTORY.answer?.(y, ctx(at0 + 2000))));
    const heard = F.readAnswer(sent);
    const rules = F.answer(y);
    expect(heard).toEqual({
      clock: y.tick + 20,
      tick: rules.tick,
      check: rules.check,
      hung: [...rules.hung],
      landing: [],
    });
    expect(heard?.hung.length).toBeGreaterThan(0);
    expect(F.readAnswer({ clock: 1, tick: 1, check: 1, hung: [{ id: 1 }] })).toBeNull();
  });
});

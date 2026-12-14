/**
 * A crate told the most it holds (`crateHolds`): one of the sizes (`CRATE_SIZES`), or none for all a
 * crate holds. It takes nothing in once it holds its size, keeps what it held past a smaller size and
 * lets it out, and never holds more than every crate of the yard holds. Its own command, refused on
 * anything but a crate or for a number that is no size, with an Undo. Its size rides what a crate is
 * set to (`Yard.set`), so a copy, a blueprint, its code, a plan of the whole yard, Undo and the check
 * carry it with no new format; and a player keeping one anywhere is kept as version 24 (`CRATE_SIZE`),
 * which a Leaf of version 23 leaves as a newer Leaf's rather than read it as holding all a crate holds.
 */
import { describe, expect, test } from "bun:test";

import { newerThan } from "@sequoia-leaf/core";

import * as F from "../src/index.ts";
import { bareLand } from "./land.ts";
import { give, must } from "./yards.ts";

const plank = F.item("plank");
/** The byte a crate told to hold at most 64 keeps, as a kept piece has it: its power of two. */
const SIXTY_FOUR = ((): F.Item => {
  const b = F.byteOfSize(64);
  if (b !== 6 || !F.isItem(b)) throw new Error("64 is kept as no byte");
  return b;
})();
/** A yard whose crates hold 128 (tier 1 and on): a crate at (4, 4) facing east. */
function yard(): { y: F.Yard; i: number } {
  const y = F.create({ land: bareLand(15, 9, [], [12, 4]), tier: 4, seed: 1 });
  must(y, { do: "build", kind: "crate", x: 4, y: 4, dir: 0 });
  return { y, i: F.at(y, 4, 4) };
}
const checkOf = (y: F.Yard): number => F.check({ ...y, history: [], redo: [] });
const run = (y: F.Yard, ticks: number): void => {
  for (let k = 0; k < ticks; k++) F.step(y);
};
/** How many the crate on a tile holds and has out. */
function count(y: F.Yard, i: number): number {
  const r = y.row[i] ?? -1;
  return (y.holders.count[r] ?? 0) + (y.holders.out[r] === F.NONE ? 0 : 1);
}
/** Feeds the crate at (4, 4) from a full crate at (2, 4) down a belt, for `ticks`. */
function fed(y: F.Yard, ticks: number): void {
  must(y, { do: "build", kind: "crate", x: 2, y: 4, dir: 0 });
  must(y, { do: "build", kind: "belt", x: 3, y: 4, dir: 0 });
  const r = y.row[F.at(y, 2, 4)] ?? -1;
  for (let k = 0; k < 100; k++) F.put(y.holders, r, plank);
  run(y, ticks);
}
/** The version a yard is kept as. */
const versionOf = (y: F.Yard): unknown => JSON.parse(F.encode(y)).v;

describe("a crate told the most it holds", () => {
  test("takes nothing in once it holds its size; told all, it fills to what a crate holds", () => {
    const { y, i } = yard();
    expect(y.open.crate).toBeGreaterThan(64);
    must(y, { do: "crate", x: 4, y: 4, open: false });
    must(y, { do: "crateHolds", x: 4, y: 4, most: 16 });
    expect(F.crateHolds(y, i)).toBe(16);
    fed(y, 600);
    expect(count(y, i)).toBe(16);
    expect(F.status(y, i)?.line).toContain("Holds 16 of 16");
    must(y, { do: "crateHolds", x: 4, y: 4, most: null });
    run(y, 600);
    expect([F.crateHolds(y, i), count(y, i)]).toEqual([y.open.crate, 100]);
  });

  test("told a size below what it holds, keeps the rest and lets it out, taking nothing until it holds less", () => {
    const { y, i } = yard();
    const r = y.row[i] ?? -1;
    for (let k = 0; k < 100; k++) F.put(y.holders, r, plank);
    must(y, { do: "crate", x: 4, y: 4, open: false });
    must(y, { do: "crateHolds", x: 4, y: 4, most: 64 });
    expect(count(y, i)).toBe(100);
    // Read back, it keeps all it held, not only its size.
    const back = F.decode(F.encode(y), y.land);
    expect(back && [count(back, i), F.crateHolds(back, i), F.check(back)]).toEqual([100, 64, F.check(y)]);
    // Fed, it takes nothing while it holds more than its size.
    fed(y, 300);
    expect(count(y, i)).toBe(100);
  });

  test("never holds more than every crate of the yard holds, and holds its size once they hold more", () => {
    const { y, i } = yard();
    must(y, { do: "crateHolds", x: 4, y: 4, most: 1024 });
    expect(F.crateHolds(y, i)).toBe(y.open.crate);
    y.open = { ...y.open, crate: 4096 };
    expect(F.crateHolds(y, i)).toBe(1024);
  });

  test("is refused on anything but a crate and for a number that is no size; reads a whole number or null", () => {
    const { y } = yard();
    must(y, { do: "build", kind: "belt", x: 7, y: 7, dir: 0 });
    for (const [x, z] of [
      [7, 7],
      [8, 8],
    ])
      expect(give(y, { do: "crateHolds", x, y: z, most: 64 })).toMatchObject({
        refused: "not_a_crate",
        why: "There is no crate there",
      });
    expect(give(y, { do: "crateHolds", x: 4, y: 4, most: 63 })).toMatchObject({ refused: "not_a_crate" });
    expect(give(y, { do: "crateHolds", x: 4, y: 4, most: 128 })).toMatchObject({ refused: "not_a_crate" });
    expect(F.readCommand({ do: "crateHolds", x: 4, y: 4, most: "64", tick: 0 })).toBeNull();
    expect(F.readCommand({ do: "crateHolds", x: 4, y: 4, most: -1, tick: 0 })).toBeNull();
    expect(F.readCommand({ do: "crateHolds", x: 4, y: 4, tick: 0 })).toBeNull();
    expect(F.REFUSED.crateHolds).toBe("not_a_crate");
  });

  test("changes the check, and set back keeps the check it had; Undo puts it back as it was", () => {
    const { y, i } = yard();
    const all = checkOf(y);
    must(y, { do: "crateHolds", x: 4, y: 4, most: 64 });
    const small = checkOf(y);
    must(y, { do: "crateHolds", x: 4, y: 4, most: null });
    expect([small === all, checkOf(y)]).toEqual([false, all]);
    must(y, { do: "crateHolds", x: 4, y: 4, most: 256 });
    const undo = (): void => must(y, { do: "undo", entry: y.history.at(-1)?.id ?? "" });
    undo();
    expect([F.crateHolds(y, i), checkOf(y)]).toEqual([y.open.crate, all]);
    undo();
    expect([F.crateHolds(y, i), checkOf(y)]).toEqual([64, small]);
  });

  test("is told to a visitor as the page wrote it, and the visitor's copy has Leaf's check", () => {
    const { y } = yard();
    const copy = F.decode(F.encode(y, { seed: false }), y.land);
    if (!copy) throw new Error("no copy");
    const c = F.readCommand({ do: "crateHolds", x: 4, y: 4, most: 64, tick: y.tick });
    if (!c) throw new Error("does not read");
    expect(F.play(y, c)).not.toHaveProperty("refused");
    const echo: unknown = JSON.parse(JSON.stringify(F.FACTORY.echo?.(y, c)));
    expect(echo).toEqual({ do: "crateHolds", x: 4, y: 4, most: 64, tick: y.tick });
    const told = F.readCommand(echo);
    if (!told) throw new Error("the echo does not read");
    expect(F.play(copy, told)).not.toHaveProperty("refused");
    expect(F.check(copy)).toBe(F.check(y));
  });
});

describe("what keeps it", () => {
  test("a crate keeps it in what it is set to, shut or not, and nothing else keeps a size", () => {
    const { y, i } = yard();
    must(y, { do: "crateHolds", x: 4, y: 4, most: 64 });
    must(y, { do: "crate", x: 4, y: 4, open: false });
    expect(F.keptAt(y, i)).toEqual({ recipe: SIXTY_FOUR, open: false });
    expect(F.keptOf({ recipe: 6 }, F.CRATE)).toEqual({ recipe: SIXTY_FOUR });
    // A byte that is no size is let go.
    expect(F.keptOf({ recipe: 5 }, F.CRATE)).toEqual({});
    expect(F.keptOf({ recipe: F.NONE }, F.CRATE)).toEqual({});
  });

  test("read back, in a copy, a blueprint, its code and a move", () => {
    const { y, i } = yard();
    must(y, { do: "crateHolds", x: 4, y: 4, most: 64 });
    const back = F.decode(F.encode(y), y.land);
    expect(back && [F.crateHolds(back, i), F.check(back)]).toEqual([64, F.check(y)]);
    must(y, { do: "copy", tiles: F.within(y, 4, 4, 4, 4), x: 10, y: 6, turns: 2 });
    must(y, { do: "saveBlueprint", slot: 0, tiles: F.within(y, 4, 4, 4, 4) });
    must(y, { do: "placeBlueprint", slot: 0, x: 10, y: 2, turns: 1 });
    const code = y.blueprints[0] && F.blueprintCode(y.blueprints[0]);
    if (!code) throw new Error("no code");
    expect(F.codePieces(code)).toEqual([{ kind: F.CRATE, x: 0, y: 0, dir: 0, span: 0, recipe: SIXTY_FOUR }]);
    must(y, { do: "pasteBlueprint", slot: 1, code });
    must(y, { do: "placeBlueprint", slot: 1, x: 8, y: 6, turns: 3 });
    must(y, { do: "move", tiles: F.within(y, 10, 2, 10, 2), x: 12, y: 2, turns: 0 });
    for (const [x, z] of [
      [10, 6],
      [12, 2],
      [8, 6],
    ] as const)
      expect(F.crateHolds(y, F.at(y, x, z))).toBe(64);
  });
});

describe("the version a player keeping it is kept as", () => {
  test("version 24 while one is told a size standing, in a blueprint or in Undo; else as before, byte for byte", () => {
    const { y } = yard();
    y.history = [];
    const before = F.encode(y);
    const was = versionOf(y);
    expect(was).not.toBe(F.CRATE_SIZE);
    must(y, { do: "crateHolds", x: 4, y: 4, most: 64 });
    expect([versionOf(y), F.needsCrateSizes(y, JSON.parse(F.encode(y)))]).toEqual([F.CRATE_SIZE, true]);
    // Set back, Undo holds it as it stood: still version 24.
    must(y, { do: "crateHolds", x: 4, y: 4, most: null });
    expect(versionOf(y)).toBe(F.CRATE_SIZE);
    y.history = [];
    expect(F.encode(y)).toBe(before);
    // Kept in a blueprint alone.
    must(y, { do: "crateHolds", x: 4, y: 4, most: 16 });
    must(y, { do: "saveBlueprint", slot: 0, tiles: F.within(y, 4, 4, 4, 4) });
    must(y, { do: "crateHolds", x: 4, y: 4, most: null });
    y.history = [];
    expect(versionOf(y)).toBe(F.CRATE_SIZE);
    must(y, { do: "deleteBlueprint", slot: 0 });
    expect([versionOf(y), F.encode(y)]).toEqual([was, before]);
  });

  test("a Leaf of version 23 leaves it as a newer Leaf's, never reading it as holding all a crate holds", () => {
    const { y } = yard();
    must(y, { do: "crateHolds", x: 4, y: 4, most: 64 });
    const text = F.encode(y);
    expect(newerThan(text, F.NAMED_ROUTES)).toBe(true);
    expect(newerThan(text, F.CRATE_SIZE)).toBe(false);
    expect(F.keptLater(text, y.land)).toBe(false);
  });
});

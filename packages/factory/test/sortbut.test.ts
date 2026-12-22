/**
 * A sorter set to everything but its item (`sortBut`): the item it is set to goes straight on, and
 * everything else out of its side, the exact mirror of a sorter set to its item only; with nothing set
 * it is a belt, whatever it is set to send. The tick asks one rule for it (`sortedWay`) wherever it
 * hands a thing on, waits for room, or tells a joiner it has one ready. Its own command, refused on
 * anything but a sorter, with an Undo. It rides the ways' byte a sorter already has, so a copy, a
 * blueprint, its code, a plan of the whole yard, Undo and the check carry it with no new format; and
 * a yard keeping one anywhere is kept as version 18 (`SORT_BUT`), which a Leaf of version 17 leaves as
 * a newer Leaf's rather than read it as sending its item only.
 */
import { describe, expect, test } from "bun:test";

import { newerThan } from "@sequoia-leaf/core";

import * as F from "../src/index.ts";
import { bareLand } from "./land.ts";
import { give, must } from "./yards.ts";

const plank = F.item("plank");
const brick = F.item("brick");
const yard = (tier = 4): F.Yard => F.create({ land: bareLand(15, 9, [], [12, 4]), tier, seed: 1 });
/** The check of a yard apart from either stack of edits. */
const checkOf = (y: F.Yard): number => F.check({ ...y, history: [], redo: [] });
const run = (y: F.Yard, ticks: number): void => {
  for (let k = 0; k < ticks; k++) F.step(y);
};

/** A shut crate at (x, y), to catch what comes; its row. */
function sink(y: F.Yard, x: number, z: number): number {
  must(y, { do: "build", kind: "crate", x, y: z, dir: 0 });
  must(y, { do: "crate", x, y: z, open: false });
  return y.row[F.at(y, x, z)] ?? -1;
}
/** A crate at (x, y) facing a way, letting out what it is given. */
function source(y: F.Yard, x: number, z: number, dir: number, things: readonly (readonly [F.Item, number])[]): void {
  must(y, { do: "build", kind: "crate", x, y: z, dir });
  const r = y.row[F.at(y, x, z)] ?? -1;
  for (const [n, c] of things) for (let k = 0; k < c; k++) F.put(y.holders, r, n);
}
const holds = (y: F.Yard, r: number): number[] => [F.held(y.holders, r, plank), F.held(y.holders, r, brick)];

/**
 * A sorter on (4, 4) facing east, set to `item` (or nothing), to everything but it with `but`, and to
 * its right with `right`; fed from behind with 5 planks and 4 bricks, a belt out of each side. What
 * reaches the crates ahead, to its left (north) and to its right (south), as [planks, bricks].
 */
function sorted(
  item: string | null,
  but: boolean,
  right = false,
  pass = false,
): Record<"ahead" | "left" | "right", number[]> {
  const y = yard();
  must(y, { do: "build", kind: "sorter", x: 4, y: 4, dir: 0, right });
  if (item !== null) must(y, { do: "sort", x: 4, y: 4, item });
  must(y, { do: "sortBut", x: 4, y: 4, but });
  if (pass) must(y, { do: "sortPass", x: 4, y: 4, pass });
  must(y, { do: "build", kind: "belt", x: 3, y: 4, dir: 0 });
  must(y, { do: "build", kind: "belt", x: 5, y: 4, dir: 0 });
  must(y, { do: "build", kind: "belt", x: 4, y: 3, dir: 3 });
  must(y, { do: "build", kind: "belt", x: 4, y: 5, dir: 1 });
  const [ahead, left, south] = [sink(y, 6, 4), sink(y, 4, 2), sink(y, 4, 6)];
  source(y, 2, 4, 0, [
    [plank, 5],
    [brick, 4],
  ]);
  run(y, 200);
  return { ahead: holds(y, ahead), left: holds(y, left), right: holds(y, south) };
}

describe("a sorter set to everything but its item", () => {
  test("sends its item straight on and everything else out of its side: the mirror of only its item", () => {
    expect(sorted("plank", false)).toEqual({ ahead: [0, 4], left: [5, 0], right: [0, 0] });
    expect(sorted("plank", true)).toEqual({ ahead: [5, 0], left: [0, 4], right: [0, 0] });
    expect(sorted("brick", true)).toEqual({ ahead: [0, 4], left: [5, 0], right: [0, 0] });
    expect(sorted("plank", true, true)).toEqual({ ahead: [5, 0], left: [0, 0], right: [0, 4] });
  });

  test("with nothing set it is a belt, whatever it is set to send, to either side", () => {
    for (const right of [false, true]) {
      expect(sorted(null, true, right)).toEqual({ ahead: [5, 4], left: [0, 0], right: [0, 0] });
      expect(sorted(null, false, right)).toEqual({ ahead: [5, 4], left: [0, 0], right: [0, 0] });
    }
  });

  test("the one rule says the way each thing goes, and the plumbing's ways say the same", () => {
    const y = yard();
    must(y, { do: "build", kind: "sorter", x: 4, y: 4, dir: 0 });
    const i = F.at(y, 4, 4);
    const ways = (): number[][] => [plank, brick].map((n) => [F.sortedWay(y, i, n), F.KIT.sendsOf(y, i, n)]);
    expect(ways()).toEqual([
      [0, 1],
      [0, 1],
    ]);
    must(y, { do: "sortBut", x: 4, y: 4, but: true });
    expect(ways()).toEqual([
      [0, 1],
      [0, 1],
    ]);
    must(y, { do: "sort", x: 4, y: 4, item: "plank" });
    expect(ways()).toEqual([
      [0, 1],
      [1, 2],
    ]);
    must(y, { do: "side", x: 4, y: 4, right: true });
    expect(ways()).toEqual([
      [0, 1],
      [2, 4],
    ]);
    must(y, { do: "sortBut", x: 4, y: 4, but: false });
    expect(ways()).toEqual([
      [2, 4],
      [0, 1],
    ]);
  });

  test("waits while its side has nowhere to put what goes there, and sends it on once it has", () => {
    const y = yard();
    must(y, { do: "build", kind: "sorter", x: 4, y: 4, dir: 0 });
    must(y, { do: "sort", x: 4, y: 4, item: "plank" });
    must(y, { do: "sortBut", x: 4, y: 4, but: true });
    must(y, { do: "build", kind: "belt", x: 3, y: 4, dir: 0 });
    // Ahead, a joiner, which would pull a thing from it: what goes ahead never waits there.
    must(y, { do: "build", kind: "joiner", x: 5, y: 4, dir: 0 });
    const ahead = sink(y, 6, 4);
    source(y, 2, 4, 0, [[brick, 4]]);
    run(y, 200);
    // A brick goes to its side, where nothing stands: it waits there, and none goes ahead. It is
    // passed over until a tile beside it has room (`Wire.waiting`), as it waits on no joiner.
    const i = F.at(y, 4, 4);
    expect([y.item[i], holds(y, ahead), y.wire?.waiting[i]]).toEqual([brick, [0, 0], 1]);
    // It says so as one set to its item only says it.
    expect(F.status(y, i)).toMatchObject({
      trouble: true,
      line: "Nowhere to send its bricks. The tile to the north is empty.",
    });
    must(y, { do: "build", kind: "belt", x: 4, y: 3, dir: 3 });
    const left = sink(y, 4, 2);
    run(y, 200);
    expect([holds(y, left), holds(y, ahead)]).toEqual([
      [0, 4],
      [0, 0],
    ]);
  });

  test("one set to everything but planks moves planks and bricks as one set to bricks only, tick for tick, waiting on a joiner that takes turns", () => {
    // The sorter's left is a joiner facing north, which takes turns with a line of planks from its west;
    // the joiner's way out is a grade I belt, so the sorter waits on it and takes its turn: at grade II
    // and at the highest grade, where the joiner pulls more than one thing a tick.
    const line = (but: boolean, grade: number): { y: F.Yard; sinks: number[] } => {
      const y = yard(9);
      const put = (kind: string, x: number, z: number, dir: number, g = grade): void =>
        must(y, { do: "build", kind, x, y: z, dir, grade: g });
      put("sorter", 4, 4, 0);
      must(y, { do: "sort", x: 4, y: 4, item: but ? "plank" : "brick" });
      must(y, { do: "sortBut", x: 4, y: 4, but });
      put("belt", 3, 4, 0);
      put("belt", 5, 4, 0);
      put("joiner", 4, 3, 3);
      put("belt", 3, 3, 0);
      put("belt", 4, 2, 3, 1);
      const sinks = [sink(y, 6, 4), sink(y, 4, 1)];
      source(y, 2, 4, 0, [
        [plank, 20],
        [brick, 20],
      ]);
      source(y, 2, 3, 0, [[plank, 20]]);
      return { y, sinks };
    };
    const top = F.highest(yard(9).open, F.SORTER);
    expect(top).toBeGreaterThan(3);
    for (const grade of [2, top]) {
      const [only, but] = [line(false, grade), line(true, grade)];
      const i = F.at(only.y, 4, 4);
      const moving = ({ y, sinks }: { y: F.Yard; sinks: number[] }): string =>
        `${y.item.join()}|${y.prog.join()}|${y.turn.join()}|${sinks.map((r) => holds(y, r)).join()}`;
      let waited = 0;
      for (let t = 0; t < 600; t++) {
        F.step(only.y);
        F.step(but.y);
        expect(moving(but)).toBe(moving(only));
        if (only.y.item[i] === brick && (only.y.prog[i] ?? 0) >= F.ACROSS) waited++;
      }
      expect(waited).toBeGreaterThan(0);
      const [ahead = -1, joined = -1] = only.sinks;
      expect([holds(only.y, ahead), holds(only.y, joined)]).toEqual([
        [20, 0],
        [20, 20],
      ]);
    }
  });
});

describe("a sorter with a full branch", () => {
  test("still uses the branch first whenever it has room", () => {
    expect(sorted("plank", false, false, true)).toEqual({ ahead: [0, 4], left: [5, 0], right: [0, 0] });
    expect(sorted("plank", true, true, true)).toEqual({ ahead: [5, 0], left: [0, 0], right: [0, 4] });
  });

  test("waits by default, then passes the waiting item and the mixed line behind it straight on", () => {
    const y = yard();
    must(y, { do: "build", kind: "sorter", x: 4, y: 4, dir: 0 });
    must(y, { do: "sort", x: 4, y: 4, item: "plank" });
    must(y, { do: "build", kind: "belt", x: 4, y: 3, dir: 3 });
    must(y, { do: "build", kind: "belt", x: 5, y: 4, dir: 0 });
    const ahead = sink(y, 6, 4);
    source(y, 3, 4, 0, [[plank, 4]]);
    const sorter = F.at(y, 4, 4);
    const branch = F.at(y, 4, 3);
    run(y, 100);
    expect([y.item[branch], y.item[sorter], holds(y, ahead)]).toEqual([plank, plank, [0, 0]]);
    F.put(y.holders, y.row[F.at(y, 3, 4)] ?? -1, brick);
    must(y, { do: "sortPass", x: 4, y: 4, pass: true });
    run(y, 100);
    expect([y.item[branch], y.item[sorter], holds(y, ahead)]).toEqual([plank, F.NONE, [3, 1]]);
  });

  test("tries the flipped branch first, waits for either exit, and never diverts straight traffic", () => {
    for (const grade of [1, F.highest(yard(9).open, F.SORTER)]) {
      const y = yard(9);
      must(y, { do: "build", kind: "sorter", x: 4, y: 4, dir: 0, right: true, grade });
      must(y, { do: "sort", x: 4, y: 4, item: "plank" });
      must(y, { do: "sortPass", x: 4, y: 4, pass: true });
      must(y, { do: "sortBut", x: 4, y: 4, but: true });
      must(y, { do: "build", kind: "belt", x: 4, y: 5, dir: 1, grade });
      must(y, { do: "build", kind: "joiner", x: 5, y: 4, dir: 0, grade });
      source(y, 3, 4, 0, [[brick, 3]]);
      const sorter = F.at(y, 4, 4);
      const branch = F.at(y, 4, 5);
      const ahead = F.at(y, 5, 4);
      run(y, 100);
      expect([y.item[branch], y.item[ahead], y.item[sorter]]).toEqual([brick, brick, brick]);
      expect(F.KIT.sendsOf(y, sorter, brick)).toBe(5);
      expect(F.KIT.sendsOf(y, sorter, plank)).toBe(1);
      const side = sink(y, 4, 6);
      F.put(y.holders, y.row[F.at(y, 3, 4)] ?? -1, plank);
      run(y, 100);
      expect([holds(y, side), y.item[sorter]]).toEqual([[0, 2], plank]);
      const straight = sink(y, 6, 4);
      run(y, 100);
      expect([holds(y, straight), y.item[sorter]]).toEqual([[1, 1], F.NONE]);
    }
  });

  test("a missing branch can pass straight on, and clearing the filter leaves an ordinary belt", () => {
    const y = yard();
    must(y, { do: "build", kind: "sorter", x: 4, y: 4, dir: 0 });
    must(y, { do: "sort", x: 4, y: 4, item: "plank" });
    must(y, { do: "sortPass", x: 4, y: 4, pass: true });
    const ahead = sink(y, 5, 4);
    source(y, 3, 4, 0, [[plank, 1]]);
    run(y, 50);
    expect(holds(y, ahead)).toEqual([1, 0]);
    must(y, { do: "sort", x: 4, y: 4, item: null });
    const side = sink(y, 4, 3);
    F.put(y.holders, y.row[F.at(y, 3, 4)] ?? -1, plank);
    run(y, 50);
    expect([holds(y, ahead), holds(y, side)]).toEqual([
      [2, 0],
      [0, 0],
    ]);
  });

  test("a busy joiner ahead gives the sorter its turn while the side belt is full", () => {
    const y = yard();
    must(y, { do: "build", kind: "sorter", x: 4, y: 4, dir: 0 });
    must(y, { do: "sort", x: 4, y: 4, item: "plank" });
    must(y, { do: "sortPass", x: 4, y: 4, pass: true });
    must(y, { do: "build", kind: "belt", x: 4, y: 3, dir: 3 });
    must(y, { do: "build", kind: "joiner", x: 5, y: 4, dir: 0 });
    must(y, { do: "build", kind: "belt", x: 5, y: 3, dir: 1 });
    source(y, 3, 4, 0, [[plank, 24]]);
    source(y, 5, 2, 1, [[brick, 24]]);
    const ahead = sink(y, 6, 4);
    run(y, 80);
    const [planks = 0, bricks = 0] = holds(y, ahead);
    expect(planks).toBeGreaterThan(0);
    expect(Math.abs(planks - bricks)).toBeLessThanOrEqual(2);
  });
});

describe("the command that sets it", () => {
  test("is refused on anything but a sorter, and reads only a yes or a no", () => {
    const y = yard();
    must(y, { do: "build", kind: "belt", x: 7, y: 7, dir: 0 });
    for (const [x, z] of [
      [7, 7],
      [8, 8],
    ])
      expect(give(y, { do: "sortBut", x, y: z, but: true })).toMatchObject({
        refused: "not_a_sorter",
        why: "There is no sorter there",
      });
    expect(F.readCommand({ do: "sortBut", x: 4, y: 4, but: 1, tick: 0 })).toBeNull();
    expect(F.readCommand({ do: "sortBut", x: 4, y: 4, tick: 0 })).toBeNull();
    expect(F.REFUSED.sortBut).toBe("not_a_sorter");
    expect(give(y, { do: "sortPass", x: 7, y: 7, pass: true })).toMatchObject({ refused: "not_a_sorter" });
    expect(F.readCommand({ do: "sortPass", x: 4, y: 4, pass: 1, tick: 0 })).toBeNull();
  });

  test("changes the check, and set back keeps the check it had; Undo puts it back as it was", () => {
    const y = yard();
    must(y, { do: "build", kind: "sorter", x: 4, y: 4, dir: 0 });
    must(y, { do: "sort", x: 4, y: 4, item: "plank" });
    const only = checkOf(y);
    must(y, { do: "sortBut", x: 4, y: 4, but: true });
    const but = checkOf(y);
    must(y, { do: "sortBut", x: 4, y: 4, but: false });
    expect([but === only, checkOf(y)]).toEqual([false, only]);
    // Each is an Undo entry of its own: undone newest first, the sorter sends everything but its item, then only it.
    must(y, { do: "sortBut", x: 4, y: 4, but: true });
    const i = F.at(y, 4, 4);
    const undo = (): void => must(y, { do: "undo", entry: y.history.at(-1)?.id ?? "" });
    undo();
    expect([F.sortsAllBut(y, i), checkOf(y)]).toEqual([false, only]);
    undo();
    expect([F.sortsAllBut(y, i), checkOf(y)]).toEqual([true, but]);
  });

  test("is told to a visitor as the page wrote it, and the visitor's copy has Leaf's check", () => {
    const y = yard();
    must(y, { do: "build", kind: "sorter", x: 4, y: 4, dir: 0 });
    const copy = F.decode(F.encode(y, { seed: false }), y.land);
    if (!copy) throw new Error("no copy");
    const c = F.readCommand({ do: "sortBut", x: 4, y: 4, but: true, tick: y.tick });
    if (!c) throw new Error("does not read");
    expect(F.play(y, c)).not.toHaveProperty("refused");
    const echo: unknown = JSON.parse(JSON.stringify(F.FACTORY.echo?.(y, c)));
    expect(echo).toEqual({ do: "sortBut", x: 4, y: 4, but: true, tick: y.tick });
    const told = F.readCommand(echo);
    if (!told) throw new Error("the echo does not read");
    expect(F.play(copy, told)).not.toHaveProperty("refused");
    expect(F.check(copy)).toBe(F.check(y));
  });
});

/** A yard that may keep a plan of the whole yard, with a sorter at (4, 4) set to planks, everything but them, to its right. */
function flagged(): { y: F.Yard; i: number } {
  const y = yard(5);
  must(y, { do: "build", kind: "sorter", x: 4, y: 4, dir: 0, right: true });
  must(y, { do: "sort", x: 4, y: 4, item: "plank" });
  must(y, { do: "sortBut", x: 4, y: 4, but: true });
  return { y, i: F.at(y, 4, 4) };
}
/** The item, side and both choices on its card. */
const how = (y: F.Yard, i: number): unknown => [y.set[i], F.sortWay(y, i), F.sortsAllBut(y, i), F.passesWhenFull(y, i)];
/** The version a yard is kept as. */
function versionOf(y: F.Yard): unknown {
  const rec: unknown = JSON.parse(F.encode(y));
  return typeof rec === "object" && rec !== null && "v" in rec ? rec.v : null;
}

describe("what keeps it", () => {
  test("a sorter keeps it in the ways' byte it has, and nothing else does", () => {
    const { y, i } = flagged();
    expect(F.keptAt(y, i)).toEqual({ recipe: plank, first: 2, ins: F.ALL_BUT });
    expect(F.keptOf({ ins: F.ALL_BUT }, F.SORTER)).toEqual({ ins: F.ALL_BUT });
    // The remaining splitter bit is not a sorter option.
    expect(F.keptOf({ ins: 4 }, F.SORTER)).toEqual({});
    expect(F.keptOf({ ins: 7 }, F.SORTER)).toEqual({ ins: F.ALL_BUT | F.PASS_WHEN_FULL });
    expect(F.keptOf({ ins: F.ALL_BUT }, F.BELT)).toEqual({});
  });

  test("read back, in a copy, a blueprint, its code and a move, each turned", () => {
    const { y, i } = flagged();
    must(y, { do: "sortPass", x: 4, y: 4, pass: true });
    const back = F.decode(F.encode(y), y.land);
    expect(back && [how(back, i), F.check(back)]).toEqual([how(y, i), F.check(y)]);
    must(y, { do: "copy", tiles: F.within(y, 4, 4, 4, 4), x: 10, y: 6, turns: 2 });
    must(y, { do: "saveBlueprint", slot: 0, tiles: F.within(y, 4, 4, 4, 4) });
    must(y, { do: "placeBlueprint", slot: 0, x: 10, y: 2, turns: 1 });
    const code = y.blueprints[0] && F.blueprintCode(y.blueprints[0]);
    if (!code) throw new Error("no code");
    expect(code.startsWith(F.CODE_PREFIX)).toBe(true);
    expect(F.codePieces(code)).toEqual([
      { kind: F.SORTER, x: 0, y: 0, dir: 0, span: 0, recipe: plank, first: 2, ins: F.ALL_BUT | F.PASS_WHEN_FULL },
    ]);
    must(y, { do: "pasteBlueprint", slot: 1, code });
    must(y, { do: "placeBlueprint", slot: 1, x: 8, y: 6, turns: 3 });
    must(y, { do: "move", tiles: F.within(y, 10, 2, 10, 2), x: 12, y: 2, turns: 0 });
    for (const [x, z, dir] of [
      [10, 6, 2],
      [12, 2, 1],
      [8, 6, 3],
    ] as const) {
      const t = F.at(y, x, z);
      expect([y.dir[t], how(y, t)]).toEqual([dir, how(y, i)]);
    }
  });

  test("a plan of the whole yard keeps it, and put back over a sorter set otherwise, sets it so again", () => {
    const { y, i } = flagged();
    must(y, { do: "sortPass", x: 4, y: 4, pass: true });
    must(y, { do: "saveYard", slot: 2 });
    must(y, { do: "sortBut", x: 4, y: 4, but: false });
    expect(how(y, i)).toEqual([plank, 2, false, true]);
    must(y, { do: "sortPass", x: 4, y: 4, pass: false });
    must(y, { do: "side", x: 4, y: 4, right: false });
    expect(how(y, i)).toEqual([plank, 1, false, false]);
    must(y, { do: "placeBlueprint", slot: 2, x: 0, y: 0, turns: 0 });
    expect(how(y, i)).toEqual([plank, 2, true, true]);
  });
});

describe("the version a yard keeping it is kept as", () => {
  test("only saves keeping Pass straight on need the new reader, even in Undo, Redo or a blueprint alone", () => {
    const { y, i } = flagged();
    y.history = [];
    const old = F.encode(y);
    const copy = F.decode(old, y.land);
    expect(copy && how(copy, i)).toEqual([plank, 2, true, false]);
    must(y, { do: "sortPass", x: 4, y: 4, pass: true });
    expect(versionOf(y)).toBe(F.SORT_PASS);
    must(y, { do: "undo", entry: y.history.at(-1)?.id });
    expect([F.passesWhenFull(y, i), versionOf(y)]).toEqual([false, F.SORT_PASS]);
    const saved = F.decode(F.encode(y), y.land);
    if (!saved) throw Error("the saved sorter did not read");
    must(saved, { do: "redo", entry: saved.redo.at(-1)?.id });
    expect(how(saved, i)).toEqual([plank, 2, true, true]);
    must(saved, { do: "sortPass", x: 4, y: 4, pass: false });
    expect(versionOf(saved)).toBe(F.SORT_PASS);
    must(saved, { do: "undo", entry: saved.history.at(-1)?.id });
    must(saved, { do: "saveBlueprint", slot: 0, tiles: [i] });
    must(saved, { do: "sortPass", x: 4, y: 4, pass: false });
    saved.history = [];
    expect(versionOf(saved)).toBe(F.SORT_PASS);
    must(saved, { do: "deleteBlueprint", slot: 0 });
    expect(F.encode(saved)).toBe(old);
  });

  test("version 18 while one is set so standing, in a blueprint or in Undo; else as before, byte for byte", () => {
    const y = yard();
    must(y, { do: "build", kind: "sorter", x: 4, y: 4, dir: 0 });
    must(y, { do: "sort", x: 4, y: 4, item: "plank" });
    y.history = [];
    const before = F.encode(y);
    const was = versionOf(y);
    expect(was).not.toBe(F.SORT_BUT);
    must(y, { do: "sortBut", x: 4, y: 4, but: true });
    expect([versionOf(y), F.needsSortBut(y, JSON.parse(F.encode(y)))]).toEqual([F.SORT_BUT, true]);
    // Set back, Undo holds it as it stood: still version 18.
    must(y, { do: "sortBut", x: 4, y: 4, but: false });
    expect(versionOf(y)).toBe(F.SORT_BUT);
    // With no history, the yard is the text it was, byte for byte.
    y.history = [];
    expect(F.encode(y)).toBe(before);
    // Kept in a blueprint alone.
    must(y, { do: "sortBut", x: 4, y: 4, but: true });
    must(y, { do: "saveBlueprint", slot: 0, tiles: F.within(y, 4, 4, 4, 4) });
    must(y, { do: "sortBut", x: 4, y: 4, but: false });
    y.history = [];
    expect(versionOf(y)).toBe(F.SORT_BUT);
    must(y, { do: "deleteBlueprint", slot: 0 });
    expect([versionOf(y), F.encode(y)]).toEqual([was, before]);
  });

  test("a board set back a tier and a sorter set so are kept together as version 18, and both read back", () => {
    const y = F.create({ seed: 3, tier: 5 });
    must(y, { do: "boardBack", back: 1 });
    expect(versionOf(y)).toBe(F.BOARD_BACK);
    const [x, z] = y.land.depot;
    must(y, { do: "build", kind: "sorter", x: x + 4, y: z + 4, dir: 0 });
    must(y, { do: "sortBut", x: x + 4, y: z + 4, but: true });
    const text = F.encode(y);
    expect(JSON.parse(text)).toMatchObject({ v: F.SORT_BUT, boardBack: 1 });
    const back = F.decode(text, y.land);
    const i = F.at(y, x + 4, z + 4);
    expect(back && [back.boardBack, F.sortsAllBut(back, i), F.check(back)]).toEqual([1, true, F.check(y)]);
    // Set forward, it is still version 18 for the sorter; the sorter set back too, 17 again for the board alone.
    must(y, { do: "sortBut", x: x + 4, y: z + 4, but: false });
    y.history = [];
    expect(versionOf(y)).toBe(F.BOARD_BACK);
  });

  test("a Leaf of version 17 leaves it as a newer Leaf's, never reading it as sending its item only", () => {
    const y = yard();
    must(y, { do: "build", kind: "sorter", x: 4, y: 4, dir: 0 });
    must(y, { do: "sortBut", x: 4, y: 4, but: true });
    const text = F.encode(y);
    // What that Leaf reads as its own (`READS` there): every version up to 17, and 18 is none of them.
    const readsAt17 = new Set([17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6]);
    expect(readsAt17.has(JSON.parse(text).v)).toBe(false);
    // Its `keptLater` asks `newerThan(text, 17)` first: so it leaves the yard as it is, unwritten.
    expect(newerThan(text, F.BOARD_BACK)).toBe(true);
    expect(newerThan(text, F.SORT_BUT)).toBe(false);
    expect(F.keptLater(text, y.land)).toBe(false);
    expect(F.keptLater(JSON.stringify({ ...JSON.parse(text), v: F.SORT_PASS + 1 }), y.land)).toBe(true);
  });
});

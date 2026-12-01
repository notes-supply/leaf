/**
 * Wide mouths at a tunnel's far mouth: what comes up out of the tunnel and what belts bring to its
 * left and right take turns, an item from each way that has one ready, as at a joiner of the same
 * grade, so that no line starves another. Without wide mouths the far mouth takes nothing from its
 * sides and plays as it always has.
 */
import { describe, expect, test } from "bun:test";

import { newerThan } from "@sequoia-leaf/core";

import * as F from "../src/index.ts";
import { learn } from "./goals.ts";
import { bareLand } from "./land.ts";
import { give, must } from "./yards.ts";

const plank = F.item("plank");
/** The ways in, as the crates feeding them stand: behind the line, its left (coming south), its right (coming north). */
const FEEDS = [
  [3, 5, 0],
  [9, 3, 1],
  [9, 7, 3],
] as const;
type Way = 0 | 1 | 2;

/** A yard in a tier, with the research named known: in tier 7 every research of tier 5 is, wide mouths among it. */
function yard(research: readonly string[], tier: number): F.Yard {
  const y = F.create({ land: bareLand(40, 11, [], [36, 5]), tier, seed: 1 });
  for (const id of research) learn(y, F.goal(id));
  y.history = [];
  return y;
}

/**
 * A line from (4, 5) east to (9, 5) at a grade: a tunnel going in at (5, 5) and coming up at (9, 5),
 * or (with `joiner`) belts to a joiner at (9, 5); belts into its left and right, a crate behind each
 * way in, and what (9, 5) hands on to at (10, 5): a cart stop, or nothing (or a slower belt to one).
 */
function line(o: {
  readonly research: readonly string[];
  readonly grade?: number;
  readonly joiner?: boolean;
  readonly out?: boolean;
  readonly tier?: number;
  /** A belt of this grade at (10, 5), between it and the cart stop, now at (11, 5). */
  readonly after?: number;
}): F.Yard {
  const y = yard(o.research, o.tier ?? 7);
  const grade = o.grade ?? 1;
  if (o.joiner) {
    for (let x = 5; x < 9; x++) must(y, { do: "build", kind: "belt", x, y: 5, dir: 0, grade });
    must(y, { do: "build", kind: "joiner", x: 9, y: 5, dir: 0, grade });
  } else must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 5, dir: 0, span: 3, grade }] }));
  must(y, { do: "build", kind: "belt", x: 4, y: 5, dir: 0, grade });
  must(y, { do: "build", kind: "belt", x: 9, y: 4, dir: 1, grade });
  must(y, { do: "build", kind: "belt", x: 9, y: 6, dir: 3, grade });
  for (const [x, z, d] of FEEDS) must(y, { do: "build", kind: "crate", x, y: z, dir: d });
  if (o.after) must(y, { do: "build", kind: "belt", x: 10, y: 5, dir: 0, grade: o.after });
  if (o.out !== false) must(y, { do: "build", kind: "stop", x: o.after ? 11 : 10, y: 5, dir: 0 });
  return y;
}

const crateOf = (y: F.Yard, w: Way): number => {
  const [x, z] = FEEDS[w];
  return y.row[F.at(y, x, z)] ?? -1;
};
const left = (y: F.Yard): number[] => ([0, 1, 2] as const).map((w) => F.held(y.holders, crateOf(y, w), plank));

/** Fills the crates of the ways named, lets the line fill for 200 ticks, and gives how many each way handed on in the next 600. */
function taken(y: F.Yard, ways: readonly Way[], ticks = 600): number[] {
  for (const w of ways) for (let k = 0; k < 400; k++) F.put(y.holders, crateOf(y, w), plank);
  for (let k = 0; k < 200; k++) F.step(y);
  const before = left(y);
  for (let k = 0; k < ticks; k++) F.step(y);
  const after = left(y);
  return before.map((b, n) => b - (after[n] ?? 0));
}

const WIDE = ["deepculvert", "widemouths"];
const NARROW = ["deepculvert"];
const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
/** The JSON `v` field of an encoded yard, or -1 if missing. */
function encodedVersion(text: string): number {
  const parsed: unknown = JSON.parse(text);
  return typeof parsed === "object" && parsed !== null && "v" in parsed && typeof parsed.v === "number" ? parsed.v : -1;
}
/** Asserts that `y` encodes as version 15 (`MOUTHS`), is newer than `TRANSPORT`, and round-trips identically. */
function assertV15(y: F.Yard): F.Yard {
  const text = F.encode(y);
  expect([encodedVersion(text), newerThan(text, F.TRANSPORT), F.keptLater(text, y.land)]).toEqual([
    F.MOUTHS,
    true,
    false,
  ]);
  const back = F.decode(text, y.land);
  if (!back) throw new Error("v15 yard did not decode");
  expect(F.check(back)).toBe(F.check(y));
  return back;
}
/** Each way's share within one item of every other way fed. */
const even = (xs: readonly number[], ways: readonly Way[]): boolean => {
  const fed = ways.map((w) => xs[w] ?? 0);
  return Math.max(...fed) - Math.min(...fed) <= 1;
};

describe("a tunnel's far mouth with wide mouths takes its ways in in turn", () => {
  test("fed from the tunnel and both sides at once, each way gets a third, as at a joiner", () => {
    const tunnel = taken(line({ research: WIDE }), [0, 1, 2]);
    const joiner = taken(line({ research: WIDE, joiner: true }), [0, 1, 2]);
    expect(even(tunnel, [0, 1, 2])).toBe(true);
    expect(sum(tunnel)).toBe(sum(joiner));
    expect(sum(tunnel)).toBe(150);
  });

  test("fed from the tunnel and one side, each gets half; from either side alone, all of it", () => {
    for (const side of [1, 2] as const) {
      const two = taken(line({ research: WIDE }), [0, side]);
      expect(even(two, [0, side])).toBe(true);
      expect(sum(two)).toBe(150);
      const one = taken(line({ research: WIDE }), [side]);
      expect(one[side]).toBe(150);
    }
  });

  test("fed from both sides alone, each gets half", () => {
    const sides = taken(line({ research: WIDE }), [1, 2]);
    expect(even(sides, [1, 2])).toBe(true);
    expect(sum(sides)).toBe(150);
  });

  test("at every grade, fed as fast as its crates give, the far mouth holds back no way: it passes as many as a joiner of that grade", () => {
    const research = [...WIDE, "lines4"];
    for (let grade = 1; grade <= 8; grade++) {
      const tunnel = taken(line({ research, grade }), [0, 1, 2]);
      const joiner = taken(line({ research, grade, joiner: true }), [0, 1, 2]);
      expect({ grade, passed: sum(tunnel) >= sum(joiner) }).toEqual({ grade, passed: true });
    }
  });

  test("at every grade, held back by a slower line after it, each way gets a third", () => {
    const research = [...WIDE, "lines4"];
    for (let grade = 1; grade <= 8; grade++) {
      const tunnel = taken(line({ research, grade, after: 1 }), [0, 1, 2]);
      expect({ grade, even: even(tunnel, [0, 1, 2]), sum: sum(tunnel) }).toEqual({ grade, even: true, sum: 150 });
    }
  });

  test("with nowhere to hand on, nothing moves and nothing is lost; given somewhere, each way takes its turn", () => {
    const y = line({ research: WIDE, out: false });
    const stuck = taken(y, [0, 1, 2], 300);
    expect(stuck).toEqual([0, 0, 0]);
    must(y, { do: "build", kind: "stop", x: 10, y: 5, dir: 0 });
    const again = taken(y, [], 600);
    expect(even(again, [0, 1, 2])).toBe(true);
    expect(sum(again)).toBe(150);
  });

  test("its next way in is kept and read back, and the yard read back plays on as the one kept", () => {
    const y = line({ research: WIDE });
    taken(y, [0, 1, 2], 37);
    const far = F.at(y, 9, 5);
    expect(y.turn[far]).not.toBe(0);
    const back = F.decode(F.encode(y), y.land);
    if (!back) throw new Error("the yard does not read back");
    expect([back.turn[far], F.check(back)]).toEqual([y.turn[far], F.check(y)]);
    for (let k = 0; k < 500; k++) {
      F.step(y);
      F.step(back);
    }
    expect(F.check(back)).toBe(F.check(y));
  });
});

/** What the tunnel's line holds and where, tick by tick: each mouth's thing and progress, and each tile under. */
function tunnelTrace(y: F.Yard, ticks: number): string[] {
  const [wayIn, far] = [F.at(y, 5, 5), F.at(y, 9, 5)];
  const at = F.tunnelOf(y, wayIn) * F.SPAN_MOST;
  const lines: string[] = [];
  for (let k = 0; k < ticks; k++) {
    F.step(y);
    const under = [0, 1, 2].map((s) => `${y.tunnels.under[at + s]}:${y.tunnels.along[at + s]}`);
    lines.push([y.item[wayIn], y.prog[wayIn], ...under, y.item[far], y.prog[far], y.turn[far]].join(" "));
  }
  return lines;
}

describe("with wide mouths and nothing at the far mouth's sides", () => {
  // Grades past 5 open in tier 7, where every yard has wide mouths: the staged yards of tiers 7 and 8 hold those (`review/golden.ts`, `replays.ts`).
  test("a tunnel plays tick for tick as it does without them, at every grade a yard without them may build", () => {
    for (let grade = 1; grade <= 5; grade++) {
      const fed = (research: readonly string[]): F.Yard => {
        const y = yard(research, 5);
        must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 5, dir: 0, span: 3, grade }] }));
        must(y, { do: "build", kind: "belt", x: 4, y: 5, dir: 0, grade });
        must(y, { do: "build", kind: "crate", x: 3, y: 5, dir: 0 });
        must(y, { do: "build", kind: "stop", x: 10, y: 5, dir: 0 });
        for (let k = 0; k < 400; k++) F.put(y.holders, y.row[F.at(y, 3, 5)] ?? -1, plank);
        return y;
      };
      expect({ grade, trace: tunnelTrace(fed(WIDE), 300) }).toEqual({ grade, trace: tunnelTrace(fed(NARROW), 300) });
    }
  });
});

describe("without wide mouths", () => {
  test("the far mouth takes nothing from its sides, the tunnel passes at its full rate, and its next way in stays as it was", () => {
    const y = line({ research: NARROW, tier: 5 });
    expect(taken(y, [0, 1, 2])).toEqual([150, 0, 0]);
    expect(y.turn[F.at(y, 9, 5)]).toBe(0);
  });

  test("neither tunnel mouth can be turned, and a blueprint with a turned far mouth is refused (while explicit straight `first: 0` is accepted)", () => {
    const y = line({ research: NARROW, tier: 5 });
    expect(F.turnable(y, 5, 5)).toBe(false);
    expect(F.turnable(y, 9, 5)).toBe(false);
    expect(give(y, { do: "turn", x: 9, y: 5, dir: 3 })).toMatchObject({ refused: "cannot_turn" });
    expect(F.pieceRefusal(y.open, { kind: F.TUNNEL, x: 5, y: 5, dir: 0, span: 3, first: 0 })).toBeNull();
    expect(F.pieceRefusal(y.open, { kind: F.TUNNEL, x: 5, y: 5, dir: 0, span: 3, first: 1 })).toBe(
      "Wide mouths are not unlocked yet",
    );
    expect(F.pieceRefusal(y.open, { kind: F.TUNNEL, x: 5, y: 5, dir: 0, span: 3, first: 2 })).toBe(
      "Wide mouths are not unlocked yet",
    );
  });
});

/**
 * A tunnel going in at (5, 5) east and coming up at (9, 5), with its far mouth turned to `outDir`
 * (`3` north / left, or `1` south / right). Its two non-output surface sides (ahead `(10, 5)` and
 * the opposite flank) are fed by crates, and its turned exit leads to a cart stop (or slower belt).
 */
function turnedLine(o: {
  readonly outDir: 1 | 3;
  readonly grade?: number;
  readonly span?: number;
  readonly sideFeeds?: boolean;
  readonly after?: number;
  readonly joinerOut?: boolean;
}): {
  readonly y: F.Yard;
  readonly crates: readonly [number, number, number];
  readonly stop: number;
} {
  const y = yard([...WIDE, "lines4"], 7);
  const grade = o.grade ?? 1;
  const span = o.span ?? 3;
  const farX = 5 + span + 1;
  must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 5, dir: 0, span, grade }] }));
  must(y, { do: "turn", x: farX, y: 5, dir: o.outDir });
  // Way-in feeder.
  must(y, { do: "build", kind: "belt", x: 4, y: 5, dir: 0, grade });
  must(y, { do: "build", kind: "crate", x: 3, y: 5, dir: 0 });
  const c0 = F.at(y, 3, 5);
  // Side feeders on the far mouth's two open non-output sides: east (ahead) and the opposite vertical side.
  let c1 = -1;
  let c2 = -1;
  if (o.sideFeeds !== false) {
    must(y, { do: "build", kind: "belt", x: farX + 1, y: 5, dir: 2, grade });
    must(y, { do: "build", kind: "crate", x: farX + 2, y: 5, dir: 2 });
    c1 = F.at(y, farX + 2, 5);
    const otherZ = o.outDir === 3 ? 6 : 4;
    const otherCrateZ = o.outDir === 3 ? 7 : 3;
    const otherDir: F.Dir = o.outDir === 3 ? 3 : 1;
    must(y, { do: "build", kind: "belt", x: farX, y: otherZ, dir: otherDir, grade });
    must(y, { do: "build", kind: "crate", x: farX, y: otherCrateZ, dir: otherDir });
    c2 = F.at(y, farX, otherCrateZ);
  }
  const dy = o.outDir === 3 ? -1 : 1;
  const outZ = 5 + dy;
  if (o.joinerOut) {
    must(y, { do: "build", kind: "joiner", x: farX, y: outZ, dir: o.outDir, grade });
    must(y, { do: "build", kind: "stop", x: farX, y: outZ + dy, dir: o.outDir });
    return { y, crates: [c0, c1, c2], stop: F.at(y, farX, outZ + dy) };
  }
  if (o.after) {
    must(y, { do: "build", kind: "belt", x: farX, y: outZ, dir: o.outDir, grade: o.after });
    must(y, { do: "build", kind: "stop", x: farX, y: outZ + dy, dir: o.outDir });
    return { y, crates: [c0, c1, c2], stop: F.at(y, farX, outZ + dy) };
  }
  must(y, { do: "build", kind: "stop", x: farX, y: outZ, dir: o.outDir });
  return { y, crates: [c0, c1, c2], stop: F.at(y, farX, outZ) };
}

function takenFromCrates(y: F.Yard, crates: readonly number[], active: readonly number[], ticks = 600): number[] {
  const refill = (): void => {
    for (const idx of active) {
      const t = crates[idx] ?? -1;
      if (t < 0) continue;
      const r = F.holderOf(y, t);
      while (F.held(y.holders, r, plank) < 1000) F.put(y.holders, r, plank);
    }
  };
  refill();
  for (let k = 0; k < 200; k++) {
    F.step(y);
    if (k % 50 === 0) refill();
  }
  refill();
  const moved = crates.map(() => 0);
  for (let k = 0; k < ticks; k++) {
    const before = crates.map((t) => (t >= 0 ? F.held(y.holders, F.holderOf(y, t), plank) : 0));
    F.step(y);
    const after = crates.map((t) => (t >= 0 ? F.held(y.holders, F.holderOf(y, t), plank) : 0));
    for (let n = 0; n < crates.length; n++) moved[n] = (moved[n] ?? 0) + ((before[n] ?? 0) - (after[n] ?? 0));
    if (k % 50 === 0) refill();
  }
  return moved;
}

describe("a tunnel's far mouth turned left or right (wide mouths)", () => {
  test("can be turned ahead, left or right, never back into its hood, and its way-in mouth stays fixed", () => {
    const y = yard(WIDE, 6);
    must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 5, dir: 0, span: 3, grade: 1 }] }));
    const far = F.at(y, 9, 5);
    expect([F.turnable(y, 5, 5), F.turnable(y, 9, 5)]).toEqual([false, true]);
    expect(give(y, { do: "turn", x: 5, y: 5, dir: 1 })).toMatchObject({ refused: "cannot_turn" });
    expect(give(y, { do: "turn", x: 9, y: 5, dir: 2 })).toMatchObject({ refused: "cannot_turn" });
    must(y, { do: "turn", x: 9, y: 5, dir: 3 });
    expect([F.farWay(y, far), F.farDir(y, far), F.nextOf(y, far)]).toEqual([1, 3, F.at(y, 9, 4)]);
    must(y, { do: "turn", x: 9, y: 5, dir: 1 });
    expect([F.farWay(y, far), F.farDir(y, far), F.nextOf(y, far)]).toEqual([2, 1, F.at(y, 9, 6)]);
    must(y, { do: "turn", x: 9, y: 5, dir: 0 });
    expect([F.farWay(y, far), F.farDir(y, far), F.nextOf(y, far)]).toEqual([0, 0, F.at(y, 10, 5)]);
  });

  test("with no side feeds, carries straight out its turned exit at every grade, including span-1 high-speed pass-through", () => {
    for (const outDir of [3, 1] as const) {
      for (const span of [1, 3] as const) {
        for (const grade of [1, 3, 6, 8] as const) {
          const { y, crates } = turnedLine({ outDir, grade, span, sideFeeds: false });
          const moved = takenFromCrates(y, crates, [0], 200);
          expect({ outDir, span, grade, moved: moved[0] }).toEqual({
            outDir,
            span,
            grade,
            moved: Math.floor((F.CARRY[grade] ?? 0) * (200 / F.ACROSS)),
          });
        }
      }
    }
  });

  test("fed from the tunnel and its two other sides (including straight ahead), all three take turns fairly at every grade", () => {
    for (const outDir of [3, 1] as const) {
      for (const grade of [1, 3, 6, 8] as const) {
        const { y, crates } = turnedLine({ outDir, grade, after: 1 });
        const moved = takenFromCrates(y, crates, [0, 1, 2], 600);
        expect({ outDir, grade, even: even(moved, [0, 1, 2]), sum: sum(moved) }).toEqual({
          outDir,
          grade,
          even: true,
          sum: 150,
        });
      }
    }
  });

  test("at full speed (no bottleneck after it), a turned far mouth passes at full rate across grades and into a fast joiner", () => {
    for (const outDir of [3, 1] as const) {
      for (const grade of [1, 6, 8] as const) {
        const { y, crates } = turnedLine({ outDir, grade, joinerOut: true });
        const moved = takenFromCrates(y, crates, [0, 1, 2], 300);
        expect({ outDir, grade, even: even(moved, [0, 1, 2]), positive: sum(moved) > 0 }).toEqual({
          outDir,
          grade,
          even: true,
          positive: true,
        });
        expect(sum(moved)).toBeGreaterThanOrEqual(
          Math.min(200, Math.floor((F.CARRY[grade] ?? 0) * (300 / F.ACROSS)) - 2),
        );
      }
    }
  });

  test("keeps its turned exit through save/decode, copy, rotated move, blueprints, codes, whole-yard plans, paste-over, and Undo", () => {
    const y = yard(WIDE, 6);
    must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 5, dir: 0, span: 3, grade: 2 }] }));
    must(y, { do: "turn", x: 9, y: 5, dir: 3, id: "turn-1" });
    const wayIn = F.at(y, 5, 5);
    const far = F.at(y, 9, 5);
    expect([F.farWay(y, far), F.farDir(y, far)]).toEqual([1, 3]);

    // Encode/decode round-trip preserves farWay and check hash.
    const back = F.decode(F.encode(y), y.land);
    if (!back) throw new Error("the yard does not read back");
    expect([F.farWay(back, far), F.check(back), F.encode(back)]).toEqual([1, F.check(y), F.encode(y)]);

    // Blueprint save, blueprint code round-trip, and rotated placement.
    must(y, { do: "saveBlueprint", slot: 0, tiles: [wayIn, far] });
    const bp = y.blueprints[0];
    if (!bp) throw new Error("blueprint not saved");
    const code = F.blueprintCode(bp);
    if (!code) throw new Error("blueprint code missing");
    expect(F.codePieces(code)).toEqual([{ kind: F.TUNNEL, x: 0, y: 0, dir: 0, span: 3, first: 1, grade: 2 }]);
    // Rotate 90° clockwise: tunnel axis becomes south (1), farWay 1 (left of south) becomes east (0)!
    must(y, { do: "placeBlueprint", slot: 0, turns: 1, x: 15, y: 2, id: "bp-1" });
    const rotFar = F.at(y, 15, 6);
    expect([y.dir[rotFar], F.farWay(y, rotFar), F.farDir(y, rotFar)]).toEqual([1, 1, 0]);

    // Copy over a straight tunnel updates its far mouth output, and Undo restores it.
    must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 8, dir: 0, span: 3, grade: 2 }] }));
    const straightFar = F.at(y, 9, 8);
    expect(F.farWay(y, straightFar)).toBe(0);
    must(y, { do: "copy", tiles: [wayIn, far], turns: 0, x: 5, y: 8, id: "copy-over" });
    expect(F.farWay(y, straightFar)).toBe(1);
    must(y, { do: "undo", entry: "copy-over" });
    expect(F.farWay(y, straightFar)).toBe(0);

    // Move preserves farWay across rotation, and Undo restores it.
    must(y, { do: "move", tiles: [wayIn, far], turns: 1, x: 20, y: 2, id: "move-1" });
    expect([y.dir[F.at(y, 20, 6)], F.farWay(y, F.at(y, 20, 6)), F.farDir(y, F.at(y, 20, 6))]).toEqual([1, 1, 0]);
    must(y, { do: "undo", entry: "move-1" });
    expect([F.farWay(y, far), F.farDir(y, far)]).toEqual([1, 3]);

    // Belt drag (`lay` with `turn`) bends a far mouth and Undo restores it.
    must(y, {
      ...F.writeAct({
        do: "lay",
        legs: [{ tunnel: false, x: 9, y: 6, dir: 1, grade: 1 }],
        turn: { x: 9, y: 5, dir: 1 },
      }),
      id: "lay-bend",
    });
    expect(F.farDir(y, far)).toBe(1);
    must(y, { do: "undo", entry: "lay-bend" });
    expect(F.farDir(y, far)).toBe(3);

    // Whole-yard plan detects far mouth changes and restores them cleanly.
    must(y, { do: "saveYard", slot: 1 });
    must(y, { do: "turn", x: 9, y: 5, dir: 0 });
    expect(F.farDir(y, far)).toBe(0);
    must(y, { do: "placeBlueprint", slot: 1, turns: 0, x: 0, y: 0 });
    expect(F.farDir(y, far)).toBe(3);
  });

  test("line painting stops at closed front by default, then flows through an opened 4th-side way-in input and out of a turned far mouth", () => {
    const y = yard(WIDE, 6);
    must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 5, dir: 0, span: 3, grade: 1 }] }));
    must(y, { do: "turn", x: 9, y: 5, dir: 3 });
    must(y, { do: "build", kind: "belt", x: 6, y: 5, dir: 2 }); // faces closed front (4th side) of way-in
    must(y, { do: "build", kind: "belt", x: 9, y: 4, dir: 3 }); // leaves turned far mouth north
    must(y, { do: "paint", x: 6, y: 5, tint: 2 });
    expect([y.tint[F.at(y, 6, 5)], y.tint[F.at(y, 5, 5)]]).toEqual([2, 0]);
    must(y, { do: "mouth", x: 5, y: 5, dir: 0, open: true });
    must(y, { do: "paint", x: 6, y: 5, tint: 3 });
    expect([y.tint[F.at(y, 6, 5)], y.tint[F.at(y, 5, 5)], y.tint[F.at(y, 9, 5)], y.tint[F.at(y, 9, 4)]]).toEqual([
      3, 3, 3, 3,
    ]);
  });

  test("a backed-up neighboring tunnel way-in mouth never stalls a turned far mouth", () => {
    const y = yard(WIDE, 6);
    // Eastbound tunnel (5,5) -> (9,5), far mouth turned north into a cart stop, fed from underground and south.
    must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 5, dir: 0, span: 3, grade: 1 }] }));
    must(y, { do: "turn", x: 9, y: 5, dir: 3 });
    must(y, { do: "build", kind: "belt", x: 4, y: 5, dir: 0, grade: 1 });
    must(y, { do: "build", kind: "crate", x: 3, y: 5, dir: 0 });
    must(y, { do: "build", kind: "belt", x: 9, y: 6, dir: 3, grade: 1 });
    must(y, { do: "build", kind: "crate", x: 9, y: 7, dir: 3 });
    must(y, { do: "build", kind: "stop", x: 9, y: 4, dir: 3 });
    // Westbound tunnel whose way-in mouth stands at (10,5) pointing west toward (9,5), backed up with nowhere to go.
    must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 10, y: 5, dir: 2, span: 1, grade: 1 }] }));
    must(y, { do: "build", kind: "crate", x: 11, y: 5, dir: 2 });
    const blocker = F.at(y, 11, 5);
    for (let k = 0; k < 20; k++) F.put(y.holders, F.holderOf(y, blocker), plank);
    const moved = takenFromCrates(y, [F.at(y, 3, 5), F.at(y, 9, 7)], [0, 1], 400);
    // The westbound entrance is backed up (not feeding (9,5)), so the turned far mouth serves both real feeds evenly.
    expect(y.item[F.at(y, 10, 5)]).toBe(plank);
    expect([even(moved, [0, 1]), sum(moved)]).toEqual([true, 100]);
  });

  test("relaying a tunnel via `lay` at another grade preserves its turned exit, while pasting a straight copy straightens it", () => {
    const y = yard(WIDE, 6);
    must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 5, dir: 0, span: 3, grade: 1 }] }));
    const wayIn = F.at(y, 5, 5);
    const far = F.at(y, 9, 5);
    must(y, { do: "turn", x: 9, y: 5, dir: 3 });
    expect([y.grade[far], F.farWay(y, far)]).toEqual([1, 1]);
    // Relay via `lay` at grade 2: upgrades the tunnel without resetting its turned exit.
    must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 5, dir: 0, span: 3, grade: 2 }] }));
    expect([y.grade[wayIn], y.grade[far], F.farWay(y, far)]).toEqual([2, 2, 1]);
    // Pasting a straight tunnel over it still sets the pasted straight exit.
    must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 8, dir: 0, span: 3, grade: 2 }] }));
    must(y, { do: "copy", tiles: [F.at(y, 5, 8), F.at(y, 9, 8)], turns: 0, x: 5, y: 5 });
    expect(F.farWay(y, far)).toBe(0);
  });

  test("saves with a sideways tunnel exit anywhere (standing, blueprint, plan, or Undo) write version 15 (`MOUTHS`) and preserve grade-4 lines", () => {
    // Straight tunnel (even with Wide mouths known) stays below MOUTHS.
    const straight = yard(WIDE, 6);
    must(straight, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 5, dir: 0, span: 3, grade: 1 }] }));
    expect(encodedVersion(F.encode(straight))).toBeLessThan(F.MOUTHS);

    // Standing turned exit at grade 1 -> v15; and at grade 8 with a grade-4 belt (must stay grade 4 on read!).
    const g1 = yard(WIDE, 6);
    must(g1, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 5, dir: 0, span: 3, grade: 1 }] }));
    must(g1, { do: "turn", x: 9, y: 5, dir: 3 });
    assertV15(g1);

    const g8 = yard([...WIDE, "lines4"], 7);
    must(g8, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 5, dir: 0, span: 3, grade: 8 }] }));
    must(g8, { do: "turn", x: 9, y: 5, dir: 1 });
    must(g8, { do: "build", kind: "belt", x: 4, y: 5, dir: 0, grade: 4 });
    const g8Back = assertV15(g8);
    expect([F.farDir(g8Back, F.at(g8Back, 9, 5)), g8Back.grade[F.at(g8Back, 4, 5)]]).toEqual([1, 4]);

    // Turned exit ONLY in a blueprint (removed from yard, history cleared).
    const bpOnly = yard(WIDE, 6);
    must(bpOnly, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 5, dir: 0, span: 3, grade: 1 }] }));
    must(bpOnly, { do: "turn", x: 9, y: 5, dir: 3 });
    must(bpOnly, { do: "saveBlueprint", slot: 0, tiles: [F.at(bpOnly, 5, 5), F.at(bpOnly, 9, 5)] });
    must(bpOnly, { do: "remove", x: 5, y: 5 });
    bpOnly.history = [];
    assertV15(bpOnly);

    // Turned exit ONLY in a whole-yard plan (straightened in yard, history cleared).
    const wholeOnly = yard(WIDE, 6);
    must(wholeOnly, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 5, dir: 0, span: 3, grade: 1 }] }));
    must(wholeOnly, { do: "turn", x: 9, y: 5, dir: 3 });
    must(wholeOnly, { do: "saveYard", slot: 1 });
    must(wholeOnly, { do: "turn", x: 9, y: 5, dir: 0 });
    wholeOnly.history = [];
    assertV15(wholeOnly);

    // Turned exit ONLY in an Undo entry (after turning back to straight, and after removing).
    const undoTurn = yard(WIDE, 6);
    must(undoTurn, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 5, dir: 0, span: 3, grade: 1 }] }));
    must(undoTurn, { do: "turn", x: 9, y: 5, dir: 3, id: "t1" });
    must(undoTurn, { do: "turn", x: 9, y: 5, dir: 0, id: "t2" });
    const undoTurnBack = assertV15(undoTurn);
    must(undoTurnBack, { do: "undo", entry: "t2" });
    expect(F.farDir(undoTurnBack, F.at(undoTurnBack, 9, 5))).toBe(3);

    const undoRemove = yard(WIDE, 6);
    must(undoRemove, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 5, dir: 0, span: 3, grade: 1 }] }));
    must(undoRemove, { do: "turn", x: 9, y: 5, dir: 1, id: "t1" });
    must(undoRemove, { do: "remove", x: 5, y: 5, id: "r1" });
    const undoRemoveBack = assertV15(undoRemove);
    must(undoRemoveBack, { do: "undo", entry: "r1" });
    expect(F.farDir(undoRemoveBack, F.at(undoRemoveBack, 9, 5))).toBe(1);
  });
});

/** Asserts that `y` encodes as version 16 (`MOUTH_WAYS`), is newer than `MOUTHS`, and round-trips identically. */
function assertV16(y: F.Yard): F.Yard {
  const text = F.encode(y);
  expect([encodedVersion(text), newerThan(text, F.MOUTHS), F.keptLater(text, y.land)]).toEqual([
    F.MOUTH_WAYS,
    true,
    false,
  ]);
  const back = F.decode(text, y.land);
  if (!back) throw new Error("v16 yard did not decode");
  expect(F.check(back)).toBe(F.check(y));
  return back;
}

describe("per-side tunnel mouth toggles (wide mouths)", () => {
  test("locked before wide mouths, and blueprints with toggled mouth sides are refused", () => {
    const y = line({ research: NARROW, tier: 5 });
    expect(give(y, { do: "mouth", x: 5, y: 5, dir: 0, open: true })).toMatchObject({
      refused: F.LOCKED,
      why: "Wide mouths are not unlocked yet",
    });
    expect(F.pieceRefusal(y.open, { kind: F.TUNNEL, x: 5, y: 5, dir: 0, span: 3, shut: 2 })).toBe(
      "Wide mouths are not unlocked yet",
    );
    expect(F.pieceRefusal(y.open, { kind: F.TUNNEL, x: 5, y: 5, dir: 0, span: 3, ins: 1 })).toBe(
      "Wide mouths are not unlocked yet",
    );
    expect(F.pieceRefusal(y.open, { kind: F.TUNNEL, x: 5, y: 5, dir: 0, span: 3, ins: 2 })).toBe(
      "Wide mouths are not unlocked yet",
    );
  });

  test("refuses hood and active output side on a far mouth, and turning onto a shut side un-shuts it cleanly (Undo restores both)", () => {
    const y = yard(WIDE, 6);
    must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 5, dir: 0, span: 3, grade: 1 }] }));
    const far = F.at(y, 9, 5);
    expect(give(y, { do: "mouth", x: 9, y: 5, dir: 2, open: true })).toMatchObject({ refused: "cannot_set_mouth" });
    expect(give(y, { do: "mouth", x: 9, y: 5, dir: 0, open: false })).toMatchObject({ refused: "cannot_set_mouth" });
    // Shut north (left) on far mouth, then turn far mouth north -> un-shuts north automatically.
    must(y, { do: "mouth", x: 9, y: 5, dir: 3, open: false, id: "m-1" });
    expect(y.shut[far]).toBe(2);
    must(y, { do: "turn", x: 9, y: 5, dir: 3, id: "t-1" });
    expect([F.farDir(y, far), y.shut[far]]).toEqual([3, 0]);
    // Undoing the turn restores both the previous east exit AND north shut!
    must(y, { do: "undo", entry: "t-1" });
    expect([F.farDir(y, far), y.shut[far]]).toEqual([0, 2]);
    must(y, { do: "undo", entry: "m-1" });
    expect(y.shut[far]).toBe(0);
  });

  test("a backed-up belt facing a shut side on a far mouth never takes items and never stalls the tunnel or the open side", () => {
    // Straight east exit: shut north (left, dir 3) while north crate backs up -> tunnel & south share evenly.
    for (const grade of [1, 6, 8] as const) {
      const y = line({ research: [...WIDE, "lines4"], grade, after: 1 });
      must(y, { do: "mouth", x: 9, y: 5, dir: 3, open: false });
      const moved = taken(y, [0, 1, 2], 600);
      expect({ grade, north: moved[1], even: even(moved, [0, 2]), sum: sum(moved) }).toEqual({
        grade,
        north: 0,
        even: true,
        sum: 150,
      });
    }
    // Shut BOTH sides on far mouth -> pure 1D chain (takesTurns === false), full throughput from tunnel alone.
    const pure = line({ research: [...WIDE, "lines4"], grade: 8 });
    must(pure, { do: "mouth", x: 9, y: 5, dir: 3, open: false });
    must(pure, { do: "mouth", x: 9, y: 5, dir: 1, open: false });
    expect(F.takesTurns(pure, F.at(pure, 9, 5))).toBe(false);
    const pureMoved = takenFromCrates(
      pure,
      FEEDS.map(([x, z]) => F.at(pure, x, z)),
      [0, 1, 2],
      200,
    );
    expect([pureMoved[1], pureMoved[2], pureMoved[0]]).toEqual([
      0,
      0,
      Math.floor((F.CARRY[8] ?? 0) * (200 / F.ACROSS)),
    ]);

    // Turned north exit: shut east (ahead, dir 0) while east crate backs up -> tunnel & south share evenly.
    const { y: turned, crates } = turnedLine({ outDir: 3, grade: 8, after: 1 });
    must(turned, { do: "mouth", x: 9, y: 5, dir: 0, open: false });
    const turnedMoved = takenFromCrates(turned, crates, [0, 1, 2], 600);
    expect([turnedMoved[1], even(turnedMoved, [0, 2]), sum(turnedMoved)]).toEqual([0, true, 150]);
  });

  test("preserves both mouths' toggles across save/decode (v16), blueprints, codes, rotation, move, paste-over, lay upgrade, whole-yard plan, and Undo", () => {
    const y = yard([...WIDE, "lines4"], 7);
    must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 5, dir: 0, span: 3, grade: 2 }] }));
    const wayIn = F.at(y, 5, 5);
    const far = F.at(y, 9, 5);
    // Way-in: open front (east), shut left (north) & behind (west); right (south) stays open.
    must(y, { do: "mouth", x: 5, y: 5, dir: 0, open: true });
    must(y, { do: "mouth", x: 5, y: 5, dir: 3, open: false });
    must(y, { do: "mouth", x: 5, y: 5, dir: 2, open: false });
    // Far mouth: turn north (left), shut east (ahead) while south stays open.
    must(y, { do: "turn", x: 9, y: 5, dir: 3 });
    must(y, { do: "mouth", x: 9, y: 5, dir: 0, open: false });
    // Also place a grade-4 belt to ensure v16 preserves grade-4 lines.
    must(y, { do: "build", kind: "belt", x: 4, y: 5, dir: 0, grade: 4 });

    expect([y.shut[wayIn], y.ins[wayIn], F.farWay(y, far), y.shut[far]]).toEqual([3, 1, 1, 1]);
    const back = assertV16(y);
    expect([
      back.shut[wayIn],
      back.ins[wayIn],
      F.farWay(back, far),
      back.shut[far],
      back.grade[F.at(back, 4, 5)],
    ]).toEqual([3, 1, 1, 1, 4]);

    // Blueprint + wb1. code + 90° clockwise rotation (axis south):
    // way-in opens south (ahead) & west (right of south), shuts north (behind) & east (left of south);
    // far mouth exits east (left of south), shuts south (ahead), opens west (right of south).
    must(y, { do: "saveBlueprint", slot: 0, tiles: [wayIn, far] });
    const bp = y.blueprints[0];
    if (!bp) throw new Error("blueprint missing");
    const code = F.blueprintCode(bp);
    if (!code) throw new Error("code missing");
    expect(F.codePieces(code)).toEqual([
      { kind: F.TUNNEL, x: 0, y: 0, dir: 0, span: 3, shut: 3, first: 1, ins: 3, grade: 2 },
    ]);
    must(y, { do: "placeBlueprint", slot: 0, turns: 1, x: 15, y: 2 });
    const rotIn = F.at(y, 15, 2);
    const rotFar = F.at(y, 15, 6);
    expect([y.dir[rotIn], y.shut[rotIn], y.ins[rotIn], F.farDir(y, rotFar), y.shut[rotFar]]).toEqual([1, 3, 1, 0, 1]);
    expect([
      F.mouthSideOpen(y, rotIn, 1), // south (ahead): open
      F.mouthSideOpen(y, rotIn, 2), // west (right): open
      F.mouthSideOpen(y, rotIn, 3), // north (behind): shut
      F.mouthSideOpen(y, rotIn, 0), // east (left): shut
      F.mouthSideOpen(y, rotFar, 1), // south (ahead): shut
      F.mouthSideOpen(y, rotFar, 2), // west (right): open
    ]).toEqual([true, true, false, false, false, true]);

    // Relay via `lay` at grade 3 preserves ALL mouth toggles and exit!
    must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 5, dir: 0, span: 3, grade: 3 }] }));
    expect([y.grade[wayIn], y.shut[wayIn], y.ins[wayIn], F.farWay(y, far), y.shut[far]]).toEqual([3, 3, 1, 1, 1]);

    // Copy over a default tunnel overwrites its mouth toggles, and Undo restores it to default.
    must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 8, dir: 0, span: 3, grade: 3 }] }));
    const plainIn = F.at(y, 5, 8);
    const plainFar = F.at(y, 9, 8);
    must(y, { do: "copy", tiles: [wayIn, far], turns: 0, x: 5, y: 8, id: "copy-toggles" });
    expect([y.shut[plainIn], y.ins[plainIn], F.farWay(y, plainFar), y.shut[plainFar]]).toEqual([3, 1, 1, 1]);
    must(y, { do: "undo", entry: "copy-toggles" });
    expect([y.shut[plainIn], y.ins[plainIn], F.farWay(y, plainFar), y.shut[plainFar]]).toEqual([0, 0, 0, 0]);

    // Whole-yard plan detects mouth toggle changes and restores them.
    must(y, { do: "saveYard", slot: 1 });
    must(y, { do: "mouth", x: 5, y: 5, dir: 0, open: false });
    must(y, { do: "mouth", x: 9, y: 5, dir: 0, open: true });
    expect([y.ins[wayIn], y.shut[far]]).toEqual([0, 0]);
    must(y, { do: "placeBlueprint", slot: 1, turns: 0, x: 0, y: 0 });
    expect([y.shut[wayIn], y.ins[wayIn], F.farWay(y, far), y.shut[far]]).toEqual([3, 1, 1, 1]);

    // v16 version guard when toggles exist ONLY in a blueprint, plan, or Undo.
    const bpOnly = yard(WIDE, 6);
    must(bpOnly, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 5, dir: 0, span: 3, grade: 1 }] }));
    must(bpOnly, { do: "mouth", x: 9, y: 5, dir: 3, open: false });
    must(bpOnly, { do: "saveBlueprint", slot: 0, tiles: [F.at(bpOnly, 5, 5), F.at(bpOnly, 9, 5)] });
    must(bpOnly, { do: "remove", x: 5, y: 5 });
    bpOnly.history = [];
    assertV16(bpOnly);

    const undoOnly = yard(WIDE, 6);
    must(undoOnly, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 5, dir: 0, span: 3, grade: 1 }] }));
    must(undoOnly, { do: "mouth", x: 5, y: 5, dir: 0, open: true, id: "m1" });
    must(undoOnly, { do: "mouth", x: 5, y: 5, dir: 0, open: false, id: "m2" });
    const undoBack = assertV16(undoOnly);
    must(undoBack, { do: "undo", entry: "m2" });
    expect(undoBack.ins[F.at(undoBack, 5, 5)]).toBe(1);
  });
});

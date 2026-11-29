/**
 * Wide mouths at a tunnel's far mouth: what comes up out of the tunnel and what belts bring to its
 * left and right take turns, an item from each way that has one ready, as at a joiner of the same
 * grade, so that no line starves another. Without wide mouths the far mouth takes nothing from its
 * sides and plays as it always has.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { learn } from "./goals.ts";
import { bareLand } from "./land.ts";
import { must } from "./yards.ts";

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
});

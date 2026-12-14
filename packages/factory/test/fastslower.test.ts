/**
 * A fast belt tile fed from a side that hands into a slower carrier does not take turns: as at every
 * grade, its ways in fill the slower line in the order the tick steps them, the first taking all it
 * brings and the next what is left of the slower line's rate. Faster than a tile a tick, it fills the
 * slower line whenever its ways in bring that much. Each layout is built in code, every crate handing
 * a thing of its own, counted at the depot.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { stepTile, wireOf } from "../src/wire.ts";
import { bareLand } from "./land.ts";
import { must } from "./yards.ts";

const LINE = F.item("plank");
const SIDE = F.item("gravel");
const DX = [1, 0, -1, 0];
const DZ = [0, 1, 0, -1];

interface Layout {
  readonly g: number;
  readonly tail: number;
  /** What the slower line starts with, of the tail's grade. */
  readonly first?: "belt" | "tunnel" | "splitter" | "joiner";
  /** Things each crate gets every `every` ticks (0: kept full). */
  readonly line: readonly [number, number];
  readonly side: readonly [number, number];
  readonly dir: number;
  readonly left: boolean;
  /** Belts between the side's crate and the fed tile. */
  readonly feeder: number;
}

/**
 * A line from a crate, the fed belt tile at (30, 30) of the line's grade, then the slower line to the
 * depot; the side's crate stands `feeder` belts off to the line's left or right. Says what the line and
 * the side passed a minute, once 600 ticks have filled the lines, over 1,200 more, and which the tick
 * steps first (by where what feeds each comes in the tick's order).
 */
function run(l: Layout): { line: number; side: number; sideFirst: boolean } {
  const [cx, cz] = [30, 30];
  const P = (k: number): [number, number] => [cx + (DX[l.dir] ?? 0) * k, cz + (DZ[l.dir] ?? 0) * k];
  const y = F.create({ land: bareLand(64, 64, [], P(16)), tier: 9, seed: 1 });
  y.open = { ...y.open, crate: 100_000 };
  const put = (kind: string, [x, z]: [number, number], dir: number, grade: number): void =>
    must(y, { do: "build", kind, x, y: z, dir, grade });
  put("crate", P(-8), l.dir, l.g);
  for (let k = -7; k <= 0; k++) put("belt", P(k), l.dir, l.g);
  let k = 1;
  const first = l.first ?? "belt";
  if (first === "tunnel") {
    const [x, z] = P(1);
    must(y, { do: "stand", pieces: [{ kind: "tunnel", x, y: z, dir: l.dir, span: 2, grade: l.tail }] });
    k = 5;
  } else if (first !== "belt") {
    put(first, P(1), l.dir, l.tail);
    k = 2;
  }
  for (; k <= 14; k++) put("belt", P(k), l.dir, l.tail);
  const sd = (l.dir + (l.left ? 3 : 1)) & 3;
  const S = (n: number): [number, number] => [cx + (DX[sd] ?? 0) * n, cz + (DZ[sd] ?? 0) * n];
  put("crate", S(l.feeder + 1), (sd + 2) & 3, l.g);
  for (let n = l.feeder; n >= 1; n--) put("belt", S(n), (sd + 2) & 3, l.g);
  const crates: [number, F.Item, readonly [number, number]][] = [
    [F.holderOf(y, F.at(y, ...P(-8))), LINE, l.line],
    [F.holderOf(y, F.at(y, ...S(l.feeder + 1))), SIDE, l.side],
  ];
  let n = 0;
  const step = (ticks: number): void => {
    for (let t = 0; t < ticks; t++, n++) {
      for (const [r, item, [amount, every]] of crates) {
        if (n % every !== 0) continue;
        if (amount === 0) while ((y.holders.count[r] ?? 0) < 40) F.put(y.holders, r, item);
        else for (let a = 0; a < amount && (y.holders.count[r] ?? 0) < 40; a++) F.put(y.holders, r, item);
      }
      F.step(y);
    }
  };
  step(600);
  const before = [LINE, SIDE].map((i) => y.depot[i] ?? 0);
  step(1200);
  const [line, side] = [LINE, SIDE].map((i, k2) =>
    Math.round((((y.depot[i] ?? 0) - (before[k2] ?? 0)) * F.MINUTE) / 1200),
  );
  const wire = wireOf(y);
  const stepsAt = (i: number): number => {
    const node = wire.nodeOf[i] ?? -1;
    for (let o = 0; o < wire.handSteps.length; o++) {
      const t = stepTile(wire.handSteps[o] ?? 0);
      if (t === i || (node >= 0 && wire.nodeOf[t] === node)) return o;
    }
    return Infinity;
  };
  return { line: line ?? 0, side: side ?? 0, sideFirst: stepsAt(F.at(y, ...S(1))) < stepsAt(F.at(y, ...P(-1))) };
}

/** Things a minute a crate fed `amount` every `every` ticks brings at most (0: kept full). */
const brings = ([amount, every]: readonly [number, number]): number =>
  amount === 0 ? Infinity : (amount * F.MINUTE) / every;

/** A count within 2 a minute of what it should be, as that. */
const near = (got: number, want: number): number => (Math.abs(got - want) <= 2 ? want : got);

/** What grade 5's rule gives: in the tick's order, each way what it brings of what the slower line has left. */
function rule(l: Layout, sideFirst: boolean): string {
  let left = F.carried(l.tail);
  const take = (b: number): number => {
    const got = Math.min(b, left);
    left -= got;
    return got;
  };
  const [a, b] = sideFirst ? [brings(l.side), brings(l.line)] : [brings(l.line), brings(l.side)];
  const firstGets = take(a);
  const secondGets = take(b);
  return sideFirst ? `${secondGets} + ${firstGets}` : `${firstGets} + ${secondGets}`;
}

const name = (l: Layout): string =>
  `g${l.g} into g${l.tail}${l.first ? ` ${l.first}` : ""} line ${l.line.join("/")} side ${l.side.join("/")} d${l.dir} ${l.left ? "L" : "R"} feeder ${l.feeder}`;

/** Each layout's line + side against the rule, within 2 a minute, for one `toEqual` that names every layout that differs. */
function holds(layouts: readonly Layout[]): void {
  const runs = layouts.map((l) => ({ l, ...run(l) }));
  expect(
    runs.map(({ l, line, side, sideFirst }) => {
      const [wl, ws] = rule(l, sideFirst).split(" + ").map(Number);
      return `${name(l)}: ${near(line, wl ?? 0)} + ${near(side, ws ?? 0)}`;
    }),
  ).toEqual(runs.map(({ l, sideFirst }) => `${name(l)}: ${rule(l, sideFirst)}`));
}

/** The 16 layouts of a row: every direction, the side from the left and the right, a feeder of 1 and of 5 belts. */
function row(g: number, tail: number, line: readonly [number, number], side: readonly [number, number]): Layout[] {
  const out: Layout[] = [];
  for (const feeder of [1, 5])
    for (let dir = 0; dir < 4; dir++)
      for (const left of [true, false]) out.push({ g, tail, line, side, dir, left, feeder });
  return out;
}

const FULL = [0, 1] as const;
const PER_TICK = [1, 1] as const;

describe("a fast belt fed from a side fills the slower line it hands into", () => {
  test("grade 8 into grade 7: the way the tick steps first takes all it brings, the other what is left", () => {
    holds([...row(8, 7, FULL, PER_TICK), ...row(8, 7, PER_TICK, PER_TICK), ...row(8, 7, FULL, [1, 3])]);
  }, 120_000);

  test("grade 9 into grades 8 and 7", () => {
    holds([...row(9, 8, PER_TICK, PER_TICK), ...row(9, 8, [12, 5], PER_TICK), ...row(9, 7, PER_TICK, [1, 2])]);
  }, 120_000);

  test("grade 7 into grade 6", () => {
    holds([...row(7, 6, PER_TICK, PER_TICK), ...row(7, 6, PER_TICK, [1, 2]), ...row(7, 6, FULL, [1, 3])]);
  }, 120_000);

  test("a slower line that starts with a tunnel, a splitter or a joiner", () => {
    const layouts: Layout[] = [];
    for (const first of ["tunnel", "splitter", "joiner"] as const)
      for (const l of row(8, 7, PER_TICK, PER_TICK)) if (l.feeder === 5) layouts.push({ ...l, first });
    holds(layouts);
  }, 120_000);
});

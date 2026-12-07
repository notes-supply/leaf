/**
 * Who gets a place at a fast merge where what comes in is more than a belt from a crate: a line that
 * reaches it through a tunnel, rows of belts each fed by a crate beside it (collector rows), a corner
 * just before it, and three ways in. Each layout is built in code, every crate handing a thing of its
 * own, counted at the depot. A line through a tunnel gets what the same line on belts gets, and a
 * joiner or a splitter takes turns, as at grade 5: an even share, all it brings to one that brings less.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { bareLand } from "./land.ts";
import { must } from "./yards.ts";

const NAMES = [
  "plank",
  "stone",
  "ore",
  "clay",
  "sand",
  "resin",
  "brick",
  "ingot",
  "pot",
  "glass",
  "oil",
  "tool",
] as const;
const ITEMS = NAMES.map((n) => F.item(n));
/** The land's side, its middle, where the line starts, the merge on it, and the line's last tile before the depot. */
const S = 40;
const C = 20;
const OFF = 2;
const M = 13;
const END = 34;

/** A yard with a line from the merge at (`M`, 0) to the depot, running `d`; `u` along it, `v` across it (`v` > 0 on its right). */
function lineYard(d: number, g: number, tail: number, merge: "belt" | "joiner" | "splitter") {
  const xz = (u: number, v: number): [number, number] =>
    d === 0
      ? [OFF + u, C + v]
      : d === 1
        ? [C - v, OFF + u]
        : d === 2
          ? [S - 1 - OFF - u, C - v]
          : [C + v, S - 1 - OFF - u];
  const y = F.create({ land: bareLand(S, S, [], xz(END + 2, 0)), tier: 9, seed: 1 });
  y.open = { ...y.open, crate: 100_000 };
  const crates: number[] = [];
  const dirs = { pu: d, pv: (d + 1) & 3, mu: (d + 2) & 3, mv: (d + 3) & 3 };
  const build = (kind: string, u: number, v: number, dir: number, grade?: number): void => {
    const [x, z] = xz(u, v);
    must(y, grade === undefined ? { do: "build", kind, x, y: z, dir } : { do: "build", kind, x, y: z, dir, grade });
    if (kind === "crate") crates.push(F.holderOf(y, F.at(y, x, z)));
  };
  const tunnel = (u: number, v: number, dir: number, span: number): void => {
    const [x, z] = xz(u, v);
    must(y, { do: "stand", pieces: [{ kind: "tunnel", x, y: z, dir, span, grade: g }] });
  };
  for (let u = M + 1; u <= END; u++) build("belt", u, 0, d, u > END - 5 ? tail : g);
  build(merge, M, 0, d, g);
  return { y, crates, dirs, build, tunnel, xz };
}

/** What each crate's thing reached the depot a minute, once two minutes have filled the lines, over two more. */
function counts(y: F.Yard, crates: readonly number[]): number[] {
  const run = (ticks: number): void => {
    for (let t = 0; t < ticks; t++) {
      crates.forEach((r, k) => {
        while ((y.holders.count[r] ?? 0) < 40) F.put(y.holders, r, ITEMS[k] ?? F.item("plank"));
      });
      F.step(y);
    }
  };
  run(2 * F.MINUTE);
  const before = crates.map((_, k) => y.depot[ITEMS[k] ?? 0] ?? 0);
  run(2 * F.MINUTE);
  return crates.map((_, k) => ((y.depot[ITEMS[k] ?? 0] ?? 0) - (before[k] ?? 0)) / 2);
}

/**
 * A collector row (three crates beside belts) turns into a line that runs through a tunnel under
 * `span` tiles, or over as many belts, straight into the merge (a belt tile); a collector row of `side`
 * crates comes in from its right. As a player's yard had it.
 */
function tunnelLine(d: number, g: number, tail: number, tunnel: boolean, side: number, span = 1): number[] {
  const { y, crates, dirs, build, tunnel: dig } = lineYard(d, g, tail, "belt");
  const wayIn = M - span - 2;
  if (tunnel) dig(wayIn, 0, dirs.pu, span);
  else for (let u = wayIn; u < M; u++) build("belt", u, 0, dirs.pu, g);
  build("belt", wayIn, 1, dirs.mv, g);
  build("crate", wayIn + 1, 1, dirs.mu);
  build("belt", wayIn - 1, 1, dirs.pu, g);
  for (let v = 2; v <= 4; v++) {
    build("belt", wayIn - 1, v, dirs.mv, g);
    build("crate", wayIn, v, dirs.mu);
  }
  for (let v = 1; v <= side; v++) {
    build("belt", M, v, dirs.mv, g);
    build("crate", M - 1, v, dirs.pu);
  }
  return counts(y, crates);
}

type Way = "B" | "L" | "R";
/** An input: `belt1`/`belt4` belts from a crate at the line's grade, `slow4` four belts of grade 3, `tun2` a tunnel under two tiles, `corner` a belt turning just before the merge, `col3` a collector row of three. */
type Input = "belt1" | "belt4" | "slow4" | "tun2" | "corner" | "col3";

/** A merge fed by `ins`, each coming in straight from behind (B), its left (L) or its right (R). */
function merged(
  kind: "belt" | "joiner" | "splitter",
  d: number,
  g: number,
  ins: readonly (readonly [Way, Input])[],
): number[] {
  const { y, crates, dirs, build, tunnel, xz } = lineYard(d, g, g, kind);
  if (kind === "splitter") {
    const [mx, mz] = xz(M, 0);
    for (const w of ["L", "R"] as const) {
      const way = w === "L" ? 1 : 2;
      if (ins.some(([x]) => x === w)) must(y, { do: "wayIn", x: mx, y: mz, way, on: true });
      else must(y, { do: "way", x: mx, y: mz, way, open: false });
    }
  }
  for (const [w, t] of ins) {
    // The tile `k` back from the merge along the input, `s` to its own right; its flow, and its own right.
    const p = (k: number, s: number): [number, number] =>
      w === "B" ? [M - k, s] : w === "L" ? [M - s, -k] : [M + s, k];
    const flow = w === "B" ? dirs.pu : w === "L" ? dirs.pv : dirs.mv;
    const right = w === "B" ? dirs.pv : w === "L" ? dirs.mu : dirs.pu;
    const at = (kind2: string, k: number, s: number, dir: number, grade?: number): void => {
      const [u, v] = p(k, s);
      build(kind2, u, v, dir, grade);
    };
    if (t === "belt1" || t === "belt4" || t === "slow4") {
      const n = t === "belt1" ? 1 : 4;
      for (let k = 1; k <= n; k++) at("belt", k, 0, flow, t === "slow4" ? 3 : g);
      at("crate", n + 1, 0, flow);
    } else if (t === "tun2") {
      const [u, v] = p(4, 0);
      tunnel(u, v, flow, 2);
      at("belt", 5, 0, flow, g);
      at("crate", 6, 0, flow);
    } else if (t === "corner") {
      at("belt", 1, 0, flow, g);
      for (let s = -1; s >= -3; s--) at("belt", 1, s, right, g);
      at("crate", 1, -4, right);
    } else
      for (let k = 1; k <= 3; k++) {
        at("belt", k, 0, flow, g);
        at("crate", k, -1, right);
      }
  }
  return counts(y, crates);
}

/** Each named layout's counts and what they should be, for one `toEqual` that names every layout that differs. */
function holds(cases: readonly (readonly [string, readonly number[], readonly number[]])[]): void {
  expect(cases.map(([name, got]) => `${name}: ${got.join(" ")}`)).toEqual(
    cases.map(([name, , want]) => `${name}: ${want.join(" ")}`),
  );
}

describe("what each line into a fast merge gets, where lines are more than a belt from a crate", () => {
  for (const g of [6, 7, 8, 9])
    test(`grade ${g}: tunnel equals belts, as a line behind with a collector row on its right, every direction, tail free and backed up`, () => {
      const cases: [string, number[], number[]][] = [];
      for (const tail of [g, g - 1])
        for (const d of [0, 1, 2, 3])
          for (const side of [1, 2, 3, 4])
            cases.push([
              `d${d} tail g${tail} side ${side}`,
              tunnelLine(d, g, tail, true, side),
              tunnelLine(d, g, tail, false, side),
            ]);
      holds(cases);
    });

  test("tunnel equals belts under two and three tiles", () => {
    const cases: [string, number[], number[]][] = [];
    for (const g of [6, 7, 8, 9])
      for (const span of [2, 3])
        for (const side of [1, 4])
          cases.push([
            `g${g} span ${span} side ${side}`,
            tunnelLine(1, g, g, true, side, span),
            tunnelLine(1, g, g, false, side, span),
          ]);
    holds(cases);
  });

  test("two lines through tunnels into a belt: the one the tick steps first keeps every place, the other gets nothing", () => {
    const cases: [string, number[], number[]][] = [];
    for (const g of [6, 7, 8, 9])
      for (const d of [0, 1, 2, 3]) {
        const got = merged("belt", d, g, [
          ["B", "tun2"],
          ["L", "tun2"],
        ]);
        cases.push([`g${g} d${d}`, [Math.min(...got), Math.max(...got)], [0, F.carried(g)]]);
      }
    holds(cases);
  });

  test("a joiner or splitter fed by two belts of one tile takes turns", () => {
    const cases: [string, number[], number[]][] = [];
    for (const kind of ["joiner", "splitter"] as const)
      for (const d of [0, 1, 2, 3])
        for (const ins of [
          [
            ["B", "belt1"],
            ["L", "belt1"],
          ],
          [
            ["L", "belt1"],
            ["R", "belt1"],
          ],
        ] as const)
          cases.push([`${kind} d${d} ${ins.map(([w]) => w).join("")}`, merged(kind, d, 6, ins), [450, 450]]);
    holds(cases);
  });

  test("a joiner or splitter fed by a corner and a collector row takes turns", () => {
    const cases: [string, number[], number[]][] = [];
    for (const kind of ["joiner", "splitter"] as const)
      for (const g of [8, 9]) {
        const got = merged(kind, 0, g, [
          ["B", "corner"],
          ["L", "col3"],
        ]);
        const half = F.carried(g) / 2;
        cases.push([
          `${kind} g${g}: behind, the collector row`,
          [got[0] ?? 0, (got[1] ?? 0) + (got[2] ?? 0) + (got[3] ?? 0)],
          [half, half],
        ]);
      }
    holds(cases);
  });

  test("three ways in, one of them slower: it gets all it brings, the other two even shares of the rest", () => {
    const cases: [string, number[], number[]][] = [];
    for (const kind of ["joiner", "splitter"] as const)
      for (const g of [7, 8, 9])
        for (const d of [0, 1])
          for (const fast of ["belt1", "belt4"] as const) {
            const rest = (F.carried(g) - F.carried(3)) / 2;
            cases.push([
              `${kind} g${g} d${d} ${fast}`,
              merged(kind, d, g, [
                ["B", fast],
                ["L", fast],
                ["R", "slow4"],
              ]),
              [rest, rest, F.carried(3)],
            ]);
          }
    holds(cases);
  });
});

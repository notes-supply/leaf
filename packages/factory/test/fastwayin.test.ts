/**
 * A tunnel's way-in mouth fed from a side does not take turns: as a belt fed from a side, its ways in
 * fill the line in the order the tick steps them, the first taking all it brings and the next what is
 * left, at every grade. Faster than a tile a tick, it passes its belt's full rate whenever its ways in
 * bring that much. Each layout is built in code: crates fed no faster than a set rate, each handing a
 * thing of its own, counted at the depot.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { stepTile, wireOf } from "../src/wire.ts";
import { bareLand } from "./land.ts";
import { must } from "./yards.ts";

const ITEMS = { line: F.item("plank"), L: F.item("gravel"), R: F.item("stone") } as const;
type Way = keyof typeof ITEMS;
const S = 64;
const C = 32;
const OFF = 9;
const END = 48;

/** What feeds a side: five belts from a crate, one belt from a crate, or another tunnel's far mouth handing straight in. */
type Feeder = "belt" | "belt1" | "far";
interface Layout {
  readonly g: number;
  /** The direction the tunnel runs. */
  readonly d: number;
  readonly span: number;
  /** Things a tick each way in brings at most, at most four waiting in its crate; none for a way not built. */
  readonly line?: number;
  readonly L?: readonly [Feeder, number];
  readonly R?: readonly [Feeder, number];
  /** A belt fed from a side in place of the tunnel. */
  readonly belt?: boolean;
}

/** The tile `u` along the flow from the way-in mouth and `v` across it (`v` > 0 on the flow's right). */
const frame =
  (d: number) =>
  (u: number, v: number): [number, number] =>
    d === 0
      ? [OFF + u, C + v]
      : d === 1
        ? [C - v, OFF + u]
        : d === 2
          ? [S - 1 - OFF - u, C - v]
          : [C + v, S - 1 - OFF - u];

/**
 * The way-in mouth at (0, 0), its tunnel under `span` tiles, out to the depot. Says what each way in
 * passed a minute, once 600 ticks have filled the lines, over 1,200 more, and the order the tick steps
 * the ways in (by where what feeds each comes in the tick's order).
 */
function run(l: Layout): { got: Record<Way, number>; order: Way[] } {
  const xz = frame(l.d);
  const y = F.create({ land: bareLand(S, S, [], xz(END + 2, 0)), tier: 9, seed: 1 });
  y.open = { ...y.open, crate: 100_000 };
  const put = (kind: string, u: number, v: number, dir: number): void => {
    const [x, z] = xz(u, v);
    must(y, { do: "build", kind, x, y: z, dir, grade: l.g });
  };
  const at = (u: number, v: number): number => F.at(y, ...xz(u, v));
  const feeds: [number, F.Item, number][] = [];
  const crate = (u: number, v: number, dir: number, w: Way, rate: number): void => {
    put("crate", u, v, dir);
    feeds.push([F.holderOf(y, at(u, v)), ITEMS[w], rate]);
  };
  if (l.line !== undefined) {
    crate(-7, 0, l.d, "line", l.line);
    for (let u = -6; u < 0; u++) put("belt", u, 0, l.d);
  }
  const [wx, wz] = xz(0, 0);
  if (l.belt) for (let u = 0; u <= l.span + 1; u++) put("belt", u, 0, l.d);
  else must(y, { do: "stand", pieces: [{ kind: "tunnel", x: wx, y: wz, dir: l.d, span: l.span, grade: l.g }] });
  for (let u = l.span + 2; u <= END; u++) put("belt", u, 0, l.d);
  for (const w of ["L", "R"] as const) {
    const side = l[w];
    if (!side) continue;
    const [feeder, rate] = side;
    const e = w === "L" ? -1 : 1;
    const flow = w === "L" ? (l.d + 1) & 3 : (l.d + 3) & 3;
    if (feeder === "far") {
      const [x, z] = xz(0, e * 3);
      must(y, { do: "stand", pieces: [{ kind: "tunnel", x, y: z, dir: flow, span: 1, grade: l.g }] });
      for (let k = 4; k <= 7; k++) put("belt", 0, e * k, flow);
      crate(0, e * 8, flow, w, rate);
    } else {
      const n = feeder === "belt" ? 5 : 1;
      for (let k = 1; k <= n; k++) put("belt", 0, e * k, flow);
      crate(0, e * (n + 1), flow, w, rate);
    }
  }
  const owed = feeds.map(() => 0);
  const step = (ticks: number): void => {
    for (let t = 0; t < ticks; t++) {
      feeds.forEach(([r, n, rate], k) => {
        owed[k] = Math.min((owed[k] ?? 0) + rate, 4);
        while ((owed[k] ?? 0) >= 1 && (y.holders.count[r] ?? 0) < 4) {
          F.put(y.holders, r, n);
          owed[k] = (owed[k] ?? 0) - 1;
        }
      });
      F.step(y);
    }
  };
  step(600);
  const before = Object.values(ITEMS).map((n) => y.depot[n] ?? 0);
  step(1200);
  const count = (w: Way, k: number): number =>
    Math.round((((y.depot[ITEMS[w]] ?? 0) - (before[k] ?? 0)) * F.MINUTE) / 1200);
  const wire = wireOf(y);
  const stepsAt = (i: number): number => {
    const node = wire.nodeOf[i] ?? -1;
    for (let o = 0; o < wire.handSteps.length; o++) {
      const t = stepTile(wire.handSteps[o] ?? 0);
      if (t === i || (node >= 0 && wire.nodeOf[t] === node)) return o;
    }
    return Infinity;
  };
  const tiles: Record<Way, number> = { line: at(-1, 0), L: at(0, -1), R: at(0, 1) };
  const built = (["line", "L", "R"] as const).filter((w) => (w === "line" ? l.line !== undefined : l[w] !== undefined));
  return {
    got: { line: count("line", 0), L: count("L", 1), R: count("R", 2) },
    order: built.toSorted((a, b) => stepsAt(tiles[a]) - stepsAt(tiles[b])),
  };
}

/** What grade 5's rule gives: in the tick's order, each way in what it brings of what the belt has left. */
function rule(l: Layout, order: readonly Way[]): Record<Way, number> {
  const brings: Record<Way, number> = {
    line: (l.line ?? 0) * F.MINUTE,
    L: (l.L?.[1] ?? 0) * F.MINUTE,
    R: (l.R?.[1] ?? 0) * F.MINUTE,
  };
  let left = F.carried(l.g);
  const out: Record<Way, number> = { line: 0, L: 0, R: 0 };
  for (const w of order) {
    out[w] = Math.min(brings[w], left);
    left -= out[w];
  }
  return out;
}

const name = (l: Layout): string =>
  `g${l.g} d${l.d} span ${l.span} line ${l.line ?? "-"} L ${l.L?.join(" ") ?? "-"} R ${l.R?.join(" ") ?? "-"}`;

/** A count within 2 a minute of what it should be, as that. */
const near = (got: number, want: number): number => (Math.abs(got - want) <= 2 ? want : got);
const shares = (c: Record<Way, number>): string => `${c.line} + ${c.L} + ${c.R}`;

/** Each layout's counts against the rule, for one `toEqual` that names every layout that differs. */
function holds(layouts: readonly Layout[]): void {
  const runs = layouts.map((l) => ({ l, ...run(l) }));
  expect(
    runs.map(({ l, got, order }) => {
      const want = rule(l, order);
      return `${name(l)}: ${shares({ line: near(got.line, want.line), L: near(got.L, want.L), R: near(got.R, want.R) })}`;
    }),
  ).toEqual(runs.map(({ l, order }) => `${name(l)}: ${shares(rule(l, order))}`));
}

/**
 * As a player's yard had it: a line from a crate, 2 things a tick, through a tunnel under 5 tiles east
 * whose way-in mouth a one-belt side feeds from the south, one thing every `every` ticks; its far mouth
 * hands into a second tunnel's way-in mouth from the side, which runs south to the depot. Says what the
 * line and the side passed a minute, once 600 ticks have filled the lines, over 1,200 more.
 */
function yardShape(g: number, every: number): string {
  const y = F.create({ land: bareLand(60, 44, [], [23, 32]), tier: 9, seed: 1 });
  y.open = { ...y.open, crate: 100_000 };
  const put = (kind: string, x: number, z: number, dir: number): void =>
    must(y, { do: "build", kind, x, y: z, dir, grade: g });
  put("crate", 10, 10, 0);
  for (let x = 11; x <= 15; x++) put("belt", x, 10, 0);
  must(y, { do: "stand", pieces: [{ kind: "tunnel", x: 16, y: 10, dir: 0, span: 5, grade: g }] });
  put("crate", 16, 12, 3);
  put("belt", 16, 11, 3);
  must(y, { do: "stand", pieces: [{ kind: "tunnel", x: 23, y: 10, dir: 1, span: 5, grade: g }] });
  for (let z = 17; z <= 30; z++) put("belt", 23, z, 1);
  const line = F.holderOf(y, F.at(y, 10, 10));
  const side = F.holderOf(y, F.at(y, 16, 12));
  let n = 0;
  const step = (ticks: number): void => {
    for (let t = 0; t < ticks; t++, n++) {
      for (let k = 0; k < 2 && (y.holders.count[line] ?? 0) < 40; k++) F.put(y.holders, line, ITEMS.line);
      if (n % every === 0 && (y.holders.count[side] ?? 0) < 1) F.put(y.holders, side, ITEMS.R);
      F.step(y);
    }
  };
  step(600);
  const before = [ITEMS.line, ITEMS.R].map((i) => y.depot[i] ?? 0);
  step(1200);
  const got = [ITEMS.line, ITEMS.R].map((i, k) =>
    Math.round((((y.depot[i] ?? 0) - (before[k] ?? 0)) * F.MINUTE) / 1200),
  );
  return `g${g} side every ${every} ticks: line ${got[0]}, side ${got[1]}`;
}

describe("a fast way-in mouth fed from a side passes its belt's full rate", () => {
  test("a player's yard's shape: a steady line of 2 a tick and a one-belt side that brings one thing every 5 ticks each get all they bring", () => {
    const cases = [8, 9].flatMap((g) => [5, 3].map((every) => [g, every] as const));
    expect(cases.map(([g, every]) => yardShape(g, every))).toEqual(
      cases.map(([g, every]) => `g${g} side every ${every} ticks: line 1200, side ${F.MINUTE / every}`),
    );
  }, 60_000);

  test("a line not full behind and a full side: the side fills what the line leaves, or the line what the side leaves, as the tick steps them", () => {
    const layouts: Layout[] = [];
    for (const g of [7, 8])
      for (const d of [0, 1, 2, 3])
        layouts.push({ g, d, span: 3, line: (2 * F.carried(g)) / 3 / F.MINUTE, L: ["belt1", 4] });
    holds(layouts);
  }, 60_000);

  test("no line behind, fed from both sides, one of them another tunnel's far mouth", () => {
    const layouts: Layout[] = [];
    for (const g of [8, 9])
      for (const d of [0, 1, 2, 3]) {
        const third = F.carried(g) / 3 / F.MINUTE;
        layouts.push({ g, d, span: 14, L: ["far", third], R: ["belt", third] });
        layouts.push({ g, d, span: 14, L: ["far", 4], R: ["belt", third] });
      }
    holds(layouts);
  }, 120_000);

  test("gets what a belt fed from a side in its place gets, where that falls short too", () => {
    const layouts: Layout[] = [];
    for (const d of [0, 1, 2, 3]) {
      layouts.push({ g: 9, d, span: 3, line: (2 * F.carried(9)) / 3 / F.MINUTE, L: ["belt1", 4] });
      layouts.push({ g: 6, d, span: 1, line: F.carried(6) / 3 / F.MINUTE, L: ["belt", 4], R: ["belt", 4] });
    }
    const show = (l: Layout): string => {
      const { got } = run(l);
      return `${name(l)}: ${got.line} + ${got.L} + ${got.R}`;
    };
    expect(layouts.map(show)).toEqual(layouts.map((l) => show({ ...l, belt: true })));
  }, 120_000);
});

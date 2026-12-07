/**
 * A fast splitter with a full line behind it passes its belt's full rate while a way out has room: a
 * thing the way it chose cannot take as far as it reaches goes on to its next way, as a refusal does
 * at every grade, and its room behind is as far as the thing could have gone, not where that way
 * placed it. Its ways out may run into merges: there the merge's rule gives its line its share (turns
 * at a joiner), and the splitter sends the rest the other way. Every crate hands a thing of its own,
 * counted where its line ends.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { catchUp } from "../src/transport.ts";
import { stepSegment } from "../src/transport/line.ts";
import { DELIVERY, wireOf } from "../src/wire.ts";
import { bareLand } from "./land.ts";
import { must } from "./yards.ts";

const PLANK = F.item("plank");
const OTHERS = (["stone", "ore", "clay"] as const).map((n) => F.item(n));
const S = 48;
const C = 24;

type Way = "A" | "L" | "R";
type Merge = "joiner" | "belt" | "splitter" | "far";
/** A way out: free into a crate, or into a merge after `lead` belts (-1: a tunnel under one tile) whose other way in is a full line. */
interface Out {
  readonly way: Way;
  readonly merge?: Merge;
  readonly lead?: number;
}
interface Layout {
  readonly g: number;
  readonly tail: number;
  readonly first?: Way | undefined;
  readonly outs: readonly Out[];
}

/**
 * Splitter S at the land's middle facing east, fed from a crate through four belts; each way out runs
 * nine tiles to a crate of its own, its last three of the tail's grade. Says what S sent each way (its
 * things reaching that way's crate) and what each merge's other line brought, a minute, once two minutes
 * have filled the lines, over two more.
 */
function run(l: Layout): { ways: number[]; others: number[] } {
  const y = F.create({ land: bareLand(S, S, [], [4, 4]), tier: 9, seed: 1 });
  y.open = { ...y.open, crate: 100_000 };
  const put = (kind: string, u: number, v: number, dir: number, grade?: number): void =>
    must(
      y,
      grade === undefined
        ? { do: "build", kind, x: C + u, y: C + v, dir }
        : { do: "build", kind, x: C + u, y: C + v, dir, grade },
    );
  const feeders: [number, F.Item][] = [];
  const holder = (u: number, v: number): number => F.holderOf(y, F.at(y, C + u, C + v));
  put("crate", -5, 0, 0);
  feeders.push([holder(-5, 0), PLANK]);
  for (let u = -4; u <= -1; u++) put("belt", u, 0, 0, l.g);
  put("splitter", 0, 0, 0, l.g);
  const wayNo = { A: 0, L: 1, R: 2 } as const;
  for (const w of ["A", "L", "R"] as const)
    if (!l.outs.some((o) => o.way === w)) must(y, { do: "way", x: C, y: C, way: wayNo[w], open: false });
  if (l.first) must(y, { do: "first", x: C, y: C, way: wayNo[l.first] });
  const sinks: number[] = [];
  l.outs.forEach((o, k) => {
    // (k along the way, s across it: s > 0 the merge's own right, where its other line comes from).
    const p = (d: number, s: number): [number, number] => (o.way === "A" ? [d, s] : o.way === "L" ? [s, -d] : [-s, d]);
    const flow = o.way === "A" ? 0 : o.way === "L" ? 3 : 1;
    const back = (flow + 3) & 3;
    const belt = (d: number, s: number, dir: number, grade = l.g): void => put("belt", ...p(d, s), dir, grade);
    const end = 9;
    let from = 1;
    if (o.merge) {
      const lead = o.lead ?? 0;
      const m = lead < 0 ? 4 : lead + 1;
      const tunnel = (d: number): void => {
        const [u, v] = p(d, 0);
        must(y, { do: "stand", pieces: [{ kind: "tunnel", x: C + u, y: C + v, dir: flow, span: 1, grade: l.g }] });
      };
      if (o.merge === "far") {
        for (let d = 1; d < m - 2; d++) belt(d, 0, flow);
        tunnel(m - 2);
      } else {
        if (lead < 0) tunnel(1);
        else for (let d = 1; d < m; d++) belt(d, 0, flow);
        put(o.merge, ...p(m, 0), flow, l.g);
        if (o.merge === "splitter") {
          const [u, v] = p(m, 0);
          must(y, { do: "wayIn", x: C + u, y: C + v, way: 2, on: true });
          must(y, { do: "way", x: C + u, y: C + v, way: 1, open: false });
        }
      }
      for (let s = 1; s <= 4; s++) belt(m, s, back);
      put("crate", ...p(m, 5), back);
      feeders.push([holder(...p(m, 5)), OTHERS[k] ?? PLANK]);
      from = m + 1;
    }
    for (let d = from; d < end; d++) belt(d, 0, flow, d > end - 4 ? l.tail : l.g);
    put("crate", ...p(end, 0), flow);
    const [u, v] = p(end, 0);
    must(y, { do: "crate", x: C + u, y: C + v, open: false });
    sinks.push(holder(u, v));
  });
  const count = (n: F.Item, r: number): number => y.holders.stock[r * F.ITEMS.length + n] ?? 0;
  const step = (ticks: number): void => {
    for (let t = 0; t < ticks; t++) {
      for (const [r, n] of feeders) while ((y.holders.count[r] ?? 0) < 40) F.put(y.holders, r, n);
      F.step(y);
    }
  };
  step(2 * F.MINUTE);
  const ways0 = sinks.map((r) => count(PLANK, r));
  const others0 = l.outs.map((_, k) => sinks.reduce((a, r) => a + count(OTHERS[k] ?? PLANK, r), 0));
  step(2 * F.MINUTE);
  return {
    ways: sinks.map((r, k) => (count(PLANK, r) - (ways0[k] ?? 0)) / 2),
    others: l.outs.flatMap((o, k) =>
      o.merge ? [(sinks.reduce((a, r) => a + count(OTHERS[k] ?? PLANK, r), 0) - (others0[k] ?? 0)) / 2] : [],
    ),
  };
}

const name = (l: Layout): string =>
  `g${l.g} tail g${l.tail} first ${l.first ?? "-"} ${l.outs.map((o) => `${o.way}:${o.merge ? `${o.merge}${o.lead === -1 ? " through a tunnel" : ` after ${o.lead ?? 0}`}` : "free"}`).join(" ")}`;

/**
 * A grade 8 splitter at (24, 24) facing east, its ways out left (north) and right (south) running free,
 * holding a thing at its edge it was refused this tick; the catch-up at the end of the tick sends it
 * again (`sendAgain`). Says which way it went.
 */
function resend(first: "L" | "R" | undefined, turn: number): string {
  const y = F.create({ land: bareLand(S, S, [], [4, 4]), tier: 9, seed: 1 });
  y.open = { ...y.open, crate: 100_000 };
  for (let x = 20; x <= 23; x++) must(y, { do: "build", kind: "belt", x, y: 24, dir: 0, grade: 8 });
  must(y, { do: "build", kind: "splitter", x: 24, y: 24, dir: 0, grade: 8 });
  must(y, { do: "way", x: 24, y: 24, way: 0, open: false });
  if (first) must(y, { do: "first", x: 24, y: 24, way: first === "L" ? 1 : 2 });
  for (let k = 1; k <= 5; k++) {
    must(y, { do: "build", kind: "belt", x: 24, y: 24 - k, dir: 3, grade: 8 });
    must(y, { do: "build", kind: "belt", x: 24, y: 24 + k, dir: 1, grade: 8 });
  }
  const s = F.at(y, 24, 24);
  y.item[s] = PLANK;
  y.prog[s] = F.ACROSS;
  y.turn[s] = ((y.turn[s] ?? 0) & ~3) | turn;
  const w = wireOf(y);
  w.phase = (w.phase + 1) & 255 || 1;
  for (const z of [23, 25]) stepSegment(y, w.nodeOf[F.at(y, 24, z)] ?? -1, w, w.waiting, DELIVERY);
  // Refused as it stepped, 48 past its edge (`blocked`).
  const node = w.nodeOf[s] ?? -1;
  w.nodeStepped[node] = w.phase;
  w.nodeHeadroom[node] = -2 - 48;
  catchUp(y, w, DELIVERY);
  const on = (dz: number): boolean => [1, 2, 3, 4, 5].some((k) => y.item[F.at(y, 24, 24 + dz * k)] === PLANK);
  return on(-1) ? "left" : on(1) ? "right" : "held";
}

describe("a fast splitter passes its belt's full rate while a way out has room", () => {
  test("into a joiner after 0, 1 or 4 belts and a free way: the joiner takes turns, the splitter sends the rest the other way", () => {
    const got: string[] = [];
    const want: string[] = [];
    for (const g of [6, 7, 8, 9])
      for (const tail of [g, g - 1])
        for (const lead of [0, 1, 4])
          for (const first of ["R", undefined] as const) {
            const l: Layout = { g, tail, first, outs: [{ way: "R", merge: "joiner", lead }, { way: "L" }] };
            const share = F.carried(Math.min(g, tail)) / 2;
            got.push(`${name(l)}: ${run(l).ways.join(" + ")}`);
            want.push(`${name(l)}: ${share} + ${F.carried(g) - share}`);
          }
    expect(got).toEqual(want);
  });

  test("into merges whose line a slower tail caps: no less in all than origin/main passes", () => {
    // Each layout's total as origin/main passes it: what bc6adf24 lost to a merge's other line.
    const cases: [Layout, number][] = [
      [
        {
          g: 7,
          tail: 6,
          outs: [
            { way: "A", merge: "joiner", lead: 1 },
            { way: "R", merge: "belt", lead: 0 },
          ],
        },
        1200,
      ],
      [
        {
          g: 9,
          tail: 8,
          outs: [
            { way: "A", merge: "far", lead: 2 },
            { way: "R", merge: "joiner", lead: 1 },
          ],
        },
        1800,
      ],
      [
        {
          g: 8,
          tail: 8,
          first: "A",
          outs: [
            { way: "A", merge: "far", lead: 2 },
            { way: "L", merge: "splitter", lead: 2 },
          ],
        },
        1800,
      ],
      [
        {
          g: 6,
          tail: 5,
          outs: [
            { way: "A", merge: "belt", lead: 1 },
            { way: "L", merge: "joiner", lead: 1 },
          ],
        },
        900,
      ],
      [{ g: 8, tail: 7, first: "R", outs: [{ way: "R", merge: "joiner", lead: 3 }, { way: "L" }] }, 1800],
    ];
    const passed = (l: Layout, total: number): string => {
      const all = run(l).ways.reduce((a, b) => a + b, 0);
      return `${name(l)}: ${all >= total ? `no less than ${total}` : all}`;
    };
    expect(cases.map(([l, total]) => passed(l, total))).toEqual(
      cases.map(([l, total]) => `${name(l)}: no less than ${total}`),
    );
  });

  test("the catch-up sends a thing it was refused again by the first way out where it is set, else by the way whose turn it is", () => {
    expect([resend("L", 2), resend("R", 1), resend(undefined, 1), resend(undefined, 2)]).toEqual([
      "left",
      "right",
      "left",
      "right",
    ]);
  });

  test("two free ways out: all to the first way out where it is set, else in turn", () => {
    const got: string[] = [];
    const want: string[] = [];
    for (const g of [6, 8, 9])
      for (const first of ["L", "R", undefined] as const) {
        const l: Layout = { g, tail: g, first, outs: [{ way: "L" }, { way: "R" }] };
        const all = F.carried(g);
        got.push(`${name(l)}: ${run(l).ways.join(" + ")}`);
        want.push(
          `${name(l)}: ${first === "L" ? `${all} + 0` : first === "R" ? `0 + ${all}` : `${all / 2} + ${all / 2}`}`,
        );
      }
    expect(got).toEqual(want);
  });
});

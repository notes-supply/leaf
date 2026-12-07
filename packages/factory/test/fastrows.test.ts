/**
 * Rows of mergers on lines faster than a tile a tick (grades 6 to 9): joiners, splitters with a way
 * turned in and belts fed from a side, each fed from one side and handing on along one belt. A carrier
 * of one tile there passes more than one thing a tick, and never caps its line below what its grade
 * and the belts round it carry: the row carries what it is fed, up to its belt's rate, whichever way
 * it faces, fairly, losing and making nothing, and the same kept and read back.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { bareLand } from "./land.ts";
import { must } from "./yards.ts";

/** A square of bare land, and the row's middle across it. */
const SIZE = 48;
const MID = 24;
/** Where along a row its first merger stands, and how far off the land's edge a row begins. */
const FIRST = 2;
const OFF = 3;
const FEED = 4;
const ITEMS = (["plank", "ingot", "gear", "wire", "brick", "stone", "clay", "sand", "resin"] as const).map((n) =>
  F.item(n),
);

type Kind = "joiner" | "splitter" | "belt";

interface Row {
  readonly kind: Kind;
  /** How many mergers, and the belt tiles between two. */
  readonly n: number;
  readonly gap?: number;
  /** The grade of the row and the belt it hands on to; of each feeding belt, or 0 for a crate beside each merger. */
  readonly g: number;
  readonly gs: number;
  /** The way the row runs (0 east, 1 south, 2 west, 3 north), and whether its feeders come from its right. */
  readonly dir?: number;
  readonly right?: boolean;
  /** The grade of the line's last three tiles before the depot, where it is slower than the row. */
  readonly tail?: number;
}

/** A tile of a row: `u` along the way it runs, `v` across it (below 0 on its left). */
function place(dir: number, u: number, v: number): readonly [number, number] {
  if (dir === 0) return [OFF + u, MID + v];
  if (dir === 1) return [MID - v, OFF + u];
  if (dir === 2) return [SIZE - 1 - OFF - u, MID - v];
  return [MID + v, SIZE - 1 - OFF - u];
}

/** Where each merger of a row stands along it. */
const mergersOf = (r: Row): number[] => Array.from({ length: r.n }, (_, k) => FIRST + k * ((r.gap ?? 0) + 1));

/** The row's belt runs this far along before the depot (`length` + 1 its middle). */
const lengthOf = (r: Row): number => (mergersOf(r).at(-1) ?? FIRST) + 6;

/**
 * Builds a row: its mergers, belts between and after them into the depot, and for each merger a crate
 * feeding it from one side, through four belts of grade `gs` or straight. Gives the yard and the feeding
 * crates' rows, in the row's order.
 */
function build(r: Row): { y: F.Yard; crates: number[] } {
  const dir = r.dir ?? 0;
  const len = lengthOf(r);
  const y = F.create({ land: bareLand(SIZE, SIZE, [], place(dir, len + 1, 0)), tier: 9, seed: 1 });
  y.open = { ...y.open, crate: 100_000 };
  const at = mergersOf(r);
  for (let u = FIRST; u < len; u++) {
    const [x, z] = place(dir, u, 0);
    const merger = at.includes(u);
    const grade = r.tail !== undefined && u >= len - 3 ? r.tail : r.g;
    must(y, { do: "build", kind: merger ? r.kind : "belt", x, y: z, dir, grade });
    if (merger && r.kind === "splitter") {
      const into = r.right ? 2 : 1;
      must(y, { do: "way", x, y: z, way: 3 - into, open: false });
      must(y, { do: "wayIn", x, y: z, way: into, on: true });
    }
  }
  const side = r.right ? 1 : -1;
  const toward = (dir + (r.right ? 3 : 1)) & 3;
  const crates: number[] = [];
  for (const u of at) {
    const far = r.gs === 0 ? 1 : FEED + 1;
    const [cx, cz] = place(dir, u, side * far);
    must(y, { do: "build", kind: "crate", x: cx, y: cz, dir: toward });
    for (let k = 1; k < far; k++) {
      const [bx, bz] = place(dir, u, side * k);
      must(y, { do: "build", kind: "belt", x: bx, y: bz, dir: toward, grade: r.gs });
    }
    crates.push(F.holderOf(y, F.at(y, cx, cz)));
  }
  return { y, crates };
}

/** Runs a yard two minutes with its crates kept full of each one's thing, then says what reached the depot a minute over two more, of each. */
function rates(y: F.Yard, crates: readonly number[]): number[] {
  const top = (): void =>
    crates.forEach((r, k) => {
      while ((y.holders.count[r] ?? 0) < 40) F.put(y.holders, r, ITEMS[k % ITEMS.length] ?? 0);
    });
  const run = (ticks: number): void => {
    for (let t = 0; t < ticks; t++) {
      top();
      F.step(y);
    }
  };
  run(2 * F.MINUTE);
  const before = ITEMS.map((n) => y.depot[n] ?? 0);
  run(2 * F.MINUTE);
  return ITEMS.map((n, k) => ((y.depot[n] ?? 0) - (before[k] ?? 0)) / 2);
}

/** What a row carries a minute into the depot. */
function rate(r: Row): number {
  const { y, crates } = build(r);
  return rates(y, crates).reduce((a, b) => a + b, 0);
}

/** What a row should carry: all its feeders bring, up to its belt's rate. */
const wanted = (r: Row): number =>
  Math.min(r.gs === 0 ? Number.POSITIVE_INFINITY : r.n * F.carried(r.gs), F.carried(r.g));

/** What each feeder of a row brings to the depot a minute, in the row's order. */
function shares(r: Row): number[] {
  const { y, crates } = build(r);
  return rates(y, crates).slice(0, r.n);
}

/** Each row's rate and what it should be, for one `toEqual`: a failure names the row. */
function check(rows: readonly Row[]): void {
  const label = (r: Row): string =>
    `${r.n} ${r.kind}s g${r.g} gs${r.gs} gap ${r.gap ?? 0} dir ${r.dir ?? 0}${r.right ? " right" : ""}`;
  expect(rows.map((r) => `${label(r)}: ${rate(r)}`)).toEqual(rows.map((r) => `${label(r)}: ${wanted(r)}`));
}

describe("rows of mergers at grades 6 to 9 carry their belt's full rate", () => {
  test("a row of 9 splitters at 1,800 a minute feeding one manifold belt holds the full rate", () => {
    // Read as mergers: each splitter takes things in by a way turned in, onto the row's belt.
    check([2, 3, 9].map((gs) => ({ kind: "splitter", n: 9, g: 8, gs })));
    // Read as splitters: a line through nine splitters, each sending its right way onto one belt beside it.
    const y = F.create({ land: bareLand(60, 17, [], [56, 8]), tier: 9, seed: 1 });
    must(y, { do: "build", kind: "crate", x: 1, y: 8, dir: 0 });
    for (let x = 2; x <= 5; x++) must(y, { do: "build", kind: "belt", x, y: 8, dir: 0, grade: 8 });
    for (let x = 6; x < 15; x++) {
      must(y, { do: "build", kind: "splitter", x, y: 8, dir: 0, grade: 8 });
      must(y, { do: "way", x, y: 8, way: 1, open: false });
    }
    must(y, { do: "build", kind: "belt", x: 15, y: 8, dir: 1, grade: 8 });
    for (let x = 6; x <= 15; x++) must(y, { do: "build", kind: "belt", x, y: 9, dir: 0, grade: 8 });
    must(y, { do: "build", kind: "belt", x: 16, y: 9, dir: 3, grade: 8 });
    for (let x = 16; x <= 54; x++) must(y, { do: "build", kind: "belt", x, y: 8, dir: 0, grade: 8 });
    expect(rates(y, [F.holderOf(y, F.at(y, 1, 8))]).reduce((a, b) => a + b, 0)).toBe(1800);
  });

  test("a merger fills its output belt at full speed when its inputs have items: 9 joiners, grades 6 to 9", () => {
    check([6, 7, 8, 9].flatMap((g) => [1, 2, 3, 9].map((gs) => ({ kind: "joiner", n: 9, g, gs }))));
  });

  test("a merger fills its output belt at full speed when its inputs have items: 9 belts fed from a side, grades 6 to 9", () => {
    // But one: grade 9 fed at 225 a minute, below (`belts in order`).
    check(
      [6, 7, 8, 9]
        .flatMap((g) => [1, 2, 3, 9].map((gs) => ({ kind: "belt" as const, n: 9, g, gs })))
        .filter((r) => r.g !== 9 || r.gs !== 2),
    );
  });

  test("the same row faces any of the four ways and is fed from either side at the same rate", () => {
    check(
      [
        [8, 2],
        [9, 3],
      ].flatMap(([g, gs]) =>
        [0, 1, 2, 3].flatMap((dir) =>
          [false, true].map((right) => ({ kind: "joiner" as const, n: 9, g: g ?? 0, gs: gs ?? 0, dir, right })),
        ),
      ),
    );
  });

  test("rows of 2 to 9 joiners, and of 20, carry all they are fed, up to the belt's rate", () => {
    check([2, 3, 4, 5, 6, 7, 8, 9, 20].flatMap((n) => [8, 9].map((g) => ({ kind: "joiner", n, g, gs: 2 }))));
    check([20].map((n) => ({ kind: "joiner", n, g: 9, gs: 1 })));
  });

  test("joiners touching, and with 1 or 3 belts between, hold the full rate", () => {
    check(
      [0, 1, 3].flatMap((gap) => [8, 9].flatMap((g) => [2, 3].map((gs) => ({ kind: "joiner", n: 9, gap, g, gs })))),
    );
  });

  test("what is fed below the belt's rate arrives whole: 9 × 225 into a grade 9 belt is 2,025, through joiners and splitters", () => {
    const rows = (["joiner", "splitter"] as const).map((kind) => ({ kind, n: 9, g: 9, gs: 2 }));
    expect(rows.map(rate)).toEqual([2025, 2025]);
  });

  test("belts in order: 9 belts fed from a side at 225 a minute into grade 9, the row's own first, as the tick steps them", () => {
    // A belt fed from a side does not take turns: the row the tick steps first goes first, as at every
    // grade, and a side feeder that reaches it with the row's things waits. The last three, where the row
    // is fullest, lose a third of what they bring; origin/main gave 225 225 150 150 225 150 150 150 150.
    expect(shares({ kind: "belt", n: 9, g: 9, gs: 2 })).toEqual([225, 225, 225, 225, 225, 225, 150, 150, 150]);
  });

  test("joiners fed by crates beside them hold the full rate", () => {
    check([6, 7, 8, 9].flatMap((g) => (["joiner", "splitter"] as const).map((kind) => ({ kind, n: 9, g, gs: 0 }))));
  });
});

/**
 * What each feeder of a row brings to the depot a minute by the rule of every grade, the line taking
 * `takes` a minute and each feeder bringing `each`: through joiners and splitters, each merger shares
 * what goes on from it evenly between its side and what comes along the row (all to one that brings
 * less); through belts fed from a side, the row the tick steps first goes first, so the first feeders
 * get all they bring and the last the rest.
 */
function ruled(r: Row, takes: number, each: number): number[] {
  const out: number[] = Array.from({ length: r.n }, () => 0);
  let room = takes;
  if (r.kind === "belt") {
    for (let k = 0; k < r.n; k++) {
      out[k] = Math.min(each, room);
      room -= out[k] ?? 0;
    }
    return out;
  }
  for (let k = r.n - 1; k >= 0; k--) {
    const behind = Math.min(each * k, F.carried(r.g));
    const side = k === 0 ? Math.min(each, room) : Math.min(each, Math.max(room / 2, room - behind));
    out[k] = side;
    room -= side;
  }
  return out;
}

describe("a row of fast mergers takes turns, keeps what it carries, and plays the same read back", () => {
  test("rows of 9 whose line a slower tail backs up: each feeder gets its share by the rule of every grade", () => {
    const rows: Row[] = [
      { kind: "joiner", n: 9, g: 9, gs: 3, tail: 8 },
      { kind: "splitter", n: 9, g: 9, gs: 3, tail: 8 },
      { kind: "belt", n: 9, g: 9, gs: 3, tail: 6 },
      { kind: "belt", n: 9, g: 8, gs: 2, tail: 5 },
      { kind: "belt", n: 9, g: 6, gs: 1, tail: 5 },
    ];
    const name = (r: Row): string => `${r.kind}s g${r.g} gs${r.gs} tail g${r.tail ?? r.g}`;
    expect(rows.map((r) => `${name(r)}: ${shares(r).join(" ")}`)).toEqual(
      rows.map((r) => `${name(r)}: ${ruled(r, F.carried(r.tail ?? r.g), F.carried(r.gs)).join(" ")}`),
    );
  });

  test("with every input full, each joiner of a row takes half from its side and half from behind", () => {
    expect(shares({ kind: "joiner", n: 3, g: 9, gs: 9 })).toEqual([600, 600, 1200]);
    expect(shares({ kind: "joiner", n: 4, g: 9, gs: 9 })).toEqual([300, 300, 600, 1200]);
    expect(shares({ kind: "splitter", n: 3, g: 8, gs: 9 })).toEqual([450, 450, 900]);
    expect(shares({ kind: "joiner", n: 3, g: 6, gs: 9 })).toEqual([225, 225, 450]);
  });

  test("every thing is counted every tick, and none comes within a tile of the one ahead but one held at its edge", () => {
    for (const kind of ["joiner", "splitter", "belt"] as const)
      for (const [g, gs, gap] of [
        [6, 2, 0],
        [7, 1, 0],
        [8, 2, 0],
        [9, 3, 0],
        [9, 9, 0],
        [9, 2, 1],
        [8, 3, 3],
      ] as const) {
        const r: Row = { kind, n: 5, g, gs, gap };
        const { y, crates } = build(r);
        crates.forEach((c, k) => {
          for (let s = 0; s < 300; s++) F.put(y.holders, c, ITEMS[k] ?? 0);
        });
        const len = lengthOf(r);
        const counted = (): string => {
          const each = ITEMS.map((n) => (y.depot[n] ?? 0) + crates.reduce((a, c) => a + F.held(y.holders, c, n), 0));
          for (let i = 0; i < y.item.length; i++) {
            const k = ITEMS.findIndex((n) => n === y.item[i]);
            if (k >= 0) each[k] = (each[k] ?? 0) + 1;
          }
          for (const c of crates) {
            const k = ITEMS.findIndex((n) => n === y.holders.out[c]);
            if (k >= 0) each[k] = (each[k] ?? 0) + 1;
          }
          return each.join(" ");
        };
        const start = counted();
        let close = 0;
        for (let t = 0; t < 2000; t++) {
          F.step(y);
          expect([kind, g, gs, gap, t, counted()]).toEqual([kind, g, gs, gap, t, start]);
          let ahead = -1;
          for (let u = len - 1; u >= FIRST; u--) {
            const i = F.at(y, ...place(0, u, 0));
            if (y.item[i] === F.NONE) continue;
            const pos = u * F.ACROSS + (y.prog[i] ?? 0);
            if (ahead >= 0 && ahead - pos < F.ACROSS && y.prog[i] !== F.ACROSS) close++;
            ahead = pos;
          }
        }
        expect([kind, g, gs, gap, close]).toEqual([kind, g, gs, gap, 0]);
        expect([kind, g, gs, gap, ITEMS.slice(0, r.n).map((n) => y.depot[n] ?? 0)]).toEqual([
          kind,
          g,
          gs,
          gap,
          ITEMS.slice(0, r.n).map(() => 300),
        ]);
      }
  });

  test("a row of fast mergers ticks the same kept and read back as live, tick for tick", () => {
    for (const r of [
      { kind: "joiner", n: 9, g: 9, gs: 2 },
      { kind: "belt", n: 9, g: 6, gs: 2 },
      { kind: "splitter", n: 9, g: 8, gs: 3, gap: 1, dir: 2, right: true },
    ] as const) {
      const { y, crates } = build(r);
      crates.forEach((c, k) => {
        for (let s = 0; s < 200; s++) F.put(y.holders, c, ITEMS[k % ITEMS.length] ?? 0);
      });
      for (let t = 0; t < 60; t++) F.step(y);
      let fresh = F.decode(F.encode(y), y.land);
      if (!fresh) throw new Error("a row of fast mergers did not read back");
      for (let t = 1; t <= 200; t++) {
        F.step(y);
        F.step(fresh);
        expect([r.kind, t, F.check(fresh)]).toEqual([r.kind, t, F.check(y)]);
        if (t % 25 === 0) {
          const again = F.decode(F.encode(y), y.land);
          if (!again) throw new Error("a row of fast mergers did not read back");
          fresh = again;
        }
      }
      expect(ITEMS.reduce((a, n) => a + (y.depot[n] ?? 0), 0)).toBeGreaterThan(300);
    }
  });
});

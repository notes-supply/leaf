/**
 * Smog split across plots (`smogsplit.ts`): a piece across more than one plot gives each its share by
 * its tiles on it, every unit to one plot, dealt by the time in the window and turned from window to
 * window; a piece on one plot gives it everything, as before; it is still slowed by the plot of its own
 * tile alone; its cards split what it makes a minute the same way; and Leaf's copy and the page's
 * deal it alike.
 */
import { describe, expect, test } from "bun:test";

import type { Ctx } from "@sequoia-leaf/core";

import * as F from "../src/index.ts";
import { smogged } from "../src/smog.ts";
import { smogParts, smogTilesOn, wholly } from "../src/smogsplit.ts";
import { CLEAN_GROUND, forget } from "./goals.ts";
import { must } from "./yards.ts";

const NAMES = ["yard", "meadow", "bank", "workings"] as const;
const SALVAGE = F.item("salvage");
const TAR = F.item("tar");
const PITCH = F.item("pitch");

/** A bare land 24 by 20 whose tiles are on plots by `on` (0 the yard, 1 the meadow, 2 the bank, 3 the workings), the depot's middle at (3, 16). */
function landBy(on: (x: number, z: number) => number): F.Land {
  const [w, h] = [24, 20];
  const plot = new Uint8Array(w * h);
  for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) plot[z * w + x] = on(x, z);
  // As many plots as the tiles are on: a plot has tiles.
  const plots = NAMES.slice(0, Math.max(...plot) + 1).map((name, n) => ({
    id: name,
    name,
    why: "",
    price: 0,
    ring: n === 0 ? 0 : 1,
    step: 0,
  }));
  const none = (): Uint8Array => new Uint8Array(w * h);
  return F.landOf({ w, h, deposit: none().fill(F.NONE), water: none(), trunk: none(), plot, plots, depot: [3, 16] });
}
/** Four plots meeting at (12, 10): the yard at the top left, the meadow top right, the bank bottom left, the workings bottom right. */
const FOUR = landBy((x, z) => (x < 12 ? 0 : 1) + (z < 10 ? 0 : 2));
/** Three plots side by side, the meadow one column wide at x 11 and the bank to the right of it. */
const STRIPES = landBy((x) => (x < 11 ? 0 : x === 11 ? 1 : 2));

/** A yard of tier 7 (all of tier 6 known, but Clean ground, so its ground clears what `SMOG` says) on a land, owning each of its plots. */
function yardOn(land: F.Land): F.Yard {
  const y = forget(F.create({ land, tier: 7, seed: 1 }), CLEAN_GROUND);
  y.plots.splice(0, y.plots.length, ...land.plots.map((p) => p.plot));
  return y;
}

/** A way a piece stands on a land: its kind, its own tile, and its tiles on each plot (by the plot's place), its own tile's plot first. */
interface Layout {
  readonly name: string;
  readonly land: F.Land;
  readonly kind: string;
  readonly at: readonly [number, number];
  readonly tiles: readonly (readonly [number, number])[];
}
const LAYOUTS: readonly Layout[] = [
  {
    name: "a 2x2 across a border down",
    land: FOUR,
    kind: "breaker",
    at: [11, 4],
    tiles: [
      [0, 2],
      [1, 2],
    ],
  },
  {
    name: "a 2x2 across a border across",
    land: FOUR,
    kind: "breaker",
    at: [5, 9],
    tiles: [
      [0, 2],
      [2, 2],
    ],
  },
  {
    name: "a 2x2 on a four-plot corner",
    land: FOUR,
    kind: "breaker",
    at: [11, 9],
    tiles: [
      [0, 1],
      [1, 1],
      [2, 1],
      [3, 1],
    ],
  },
  {
    name: "a 3x3 across a border, 6 and 3",
    land: FOUR,
    kind: "still",
    at: [12, 4],
    tiles: [
      [1, 6],
      [0, 3],
    ],
  },
  {
    name: "a 3x3 on three plots, 3, 3 and 3",
    land: STRIPES,
    kind: "still",
    at: [11, 4],
    tiles: [
      [1, 3],
      [0, 3],
      [2, 3],
    ],
  },
  {
    name: "a 3x3 on a four-plot corner",
    land: FOUR,
    kind: "still",
    at: [12, 10],
    tiles: [
      [3, 4],
      [1, 2],
      [2, 2],
      [0, 1],
    ],
  },
];
/** The layouts a steady piece is within one unit of its share in every window: all but a 3x3 on a corner, within two. */
const withinOne = (l: Layout): boolean => l.tiles.length < 4 || l.kind !== "still";

/** A yard on the layout's land with its piece standing facing `dir`: the yard and the piece's own tile. */
function standing(l: Layout, dir: number): { y: F.Yard; i: number } {
  const y = yardOn(l.land);
  must(y, { do: "build", kind: l.kind, x: l.at[0], y: l.at[1], dir });
  return { y, i: F.at(y, l.at[0], l.at[1]) };
}
/** What each plot has made since it was last counted, by its place. */
const madeNow = (y: F.Yard): number[] => Array.from(y.smog.made);
const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

/**
 * A piece finishing a thing every `beat` ticks from tick `from`, `n` smog each, for so many windows
 * from the first: what each plot was given in each window (`made` started again at each count, as
 * `countSmog` does), and in all.
 */
function beating(y: F.Yard, i: number, beat: number, from: number, windows: number, n = 1) {
  const each: number[][] = [];
  const all = Array.from({ length: y.land.plots.length }, () => 0);
  for (let w = 0; w < windows; w++) {
    y.smog.made.fill(0);
    for (let t = w * F.SMOG.every + 1; t <= (w + 1) * F.SMOG.every; t++) {
      if (t < from || (t - from) % beat !== 0) continue;
      y.tick = t;
      smogged(y, i, n);
    }
    const got = madeNow(y);
    got.forEach((v, p) => (all[p] = (all[p] ?? 0) + v));
    each.push(got);
  }
  return { each, all };
}
/** How far each plot's count is from its tiles' share of their sum, the most of them. */
function off(l: Layout, got: readonly number[]): number {
  const parts = sum(l.tiles.map(([, c]) => c));
  const total = sum(got);
  return Math.max(...l.tiles.map(([p, c]) => Math.abs((got[p] ?? 0) - (total * c) / parts)));
}

describe("a piece on one plot", () => {
  test("gives that plot all it makes, at every tick and in every facing, as before, held at the most a count holds", () => {
    const y = yardOn(FOUR);
    must(y, { do: "build", kind: "breaker", x: 4, y: 4, dir: 0 });
    must(y, { do: "build", kind: "still", x: 16, y: 15, dir: 3 });
    for (const [x, z, p] of [
      [4, 4, 0],
      [16, 15, 3],
    ] as const) {
      const i = F.at(y, x, z);
      expect([wholly(y, i, p), smogParts(y, i), smogTilesOn(y, i, p)]).toEqual([
        true,
        x === 4 ? 4 : 9,
        x === 4 ? 4 : 9,
      ]);
      for (let t = 1; t <= 2 * F.SMOG.every; t++)
        for (const n of [1, 2, 4]) {
          y.tick = t;
          const was = madeNow(y);
          smogged(y, i, n);
          expect(madeNow(y)).toEqual(was.map((v, q) => (q === p ? Math.min(0xffff, v + n) : v)));
        }
      y.smog.made[p] = 0xfffe;
      smogged(y, i, 4);
      expect(y.smog.made[p]).toBe(0xffff);
      y.smog.made.fill(0);
    }
  });
});

describe("a piece across plots", () => {
  for (const l of LAYOUTS)
    test(`${l.name} gives each plot it stands on a unit at a time, the plots' tiles as they stand, in every facing`, () => {
      for (const dir of [0, 1, 2, 3]) {
        const { y, i } = standing(l, dir);
        const own = y.land.plot[i] ?? F.NONE;
        expect([wholly(y, i, own), l.tiles[0]?.[0]]).toEqual([false, own]);
        expect(l.tiles.map(([p]) => smogTilesOn(y, i, p))).toEqual(l.tiles.map(([, c]) => c));
        expect(smogParts(y, i)).toBe(sum(l.tiles.map(([, c]) => c)));
        // Every finish adds what it makes in all, whatever the tick, each unit to a plot it stands on.
        for (let t = 1; t <= 3 * F.SMOG.every; t++)
          for (const n of [1, 2, 4]) {
            y.tick = t;
            const was = madeNow(y);
            smogged(y, i, n);
            const added = madeNow(y).map((v, p) => v - (was[p] ?? 0));
            expect(sum(added)).toBe(n);
            expect(added.every((v, p) => v === 0 || l.tiles.some(([q]) => q === p))).toBe(true);
          }
      }
    });

  test("a steady piece gives each plot its share in every window, within one unit across a border and two on a 3x3's corner, whatever its beat and facing", () => {
    for (const l of LAYOUTS) {
      let worst = 0;
      for (const dir of [0, 1, 2, 3]) {
        const { y, i } = standing(l, dir);
        for (let beat = 1; beat <= 150; beat++)
          for (let from = 1; from <= Math.min(beat, F.SMOG.every); from += beat > 12 ? 7 : 1) {
            const { each } = beating(y, i, beat, from, 9);
            for (const got of each) worst = Math.max(worst, off(l, got));
          }
      }
      expect([l.name, worst <= (withinOne(l) ? 1 : 2)]).toEqual([l.name, true]);
    }
  });

  test("the units of one finish are spread through the window: a powerhouse's 4 for a piece of pitch go 2 and 2, or 1 to each of four plots", () => {
    for (const [x, z, plots] of [
      [11, 4, [0, 1]],
      [5, 9, [0, 2]],
      [11, 9, [0, 1, 2, 3]],
    ] as const) {
      const y = yardOn(FOUR);
      must(y, { do: "build", kind: "powerhouse", x, y: z, dir: 0 });
      const i = F.at(y, x, z);
      for (let t = 1; t <= 4 * F.SMOG.every; t++) {
        y.tick = t;
        y.smog.made.fill(0);
        smogged(y, i, 4);
        expect(madeNow(y).filter((v) => v > 0)).toEqual(plots.map(() => 4 / plots.length));
      }
    }
  });

  test("a piece whose beat divides the window gives each plot exactly its share over each set of windows, one for each turn", () => {
    for (const l of LAYOUTS) {
      const { y, i } = standing(l, 0);
      const parts = smogParts(y, i);
      // The turns are by the plots' smallest common share: windows in a set, one for each.
      const share = l.tiles.map(([, c]) => c).reduce((a, b) => (b === 0 ? a : gcd(b, a % b)));
      const set = parts / share;
      for (const beat of [1, 2, 4, 5, 10, 20, 25, 50, 100])
        for (const from of [1, 3, 17]) {
          if (from > beat) continue;
          const { all } = beating(y, i, beat, from, set * 3);
          expect([l.name, beat, from, off(l, all)]).toEqual([l.name, beat, from, 0]);
        }
    }
  });

  test("no beat falls into step with the turns: over many windows every plot has its share, give or take what chance gives", () => {
    for (const l of LAYOUTS) {
      const { y, i } = standing(l, 0);
      const parts = smogParts(y, i);
      for (let beat = 1; beat <= 300; beat += beat < 40 ? 1 : 3) {
        const { all } = beating(y, i, beat, 1 + (beat % 7), 360);
        const total = sum(all);
        // A beat in step with the turns would give a plot all or none; a slow one wanders as a coin does.
        for (const [p, c] of l.tiles) {
          const share = (total * c) / parts;
          const fair = Math.abs((all[p] ?? 0) - share) <= 2 + 4 * Math.sqrt(share);
          expect([l.name, beat, p, fair]).toEqual([l.name, beat, p, true]);
        }
      }
    }
  });
});

/** The greatest whole number that divides both. */
const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/** Pylons from the depot on FOUR to every piece the tests build there. */
function powered(y: F.Yard): void {
  for (const [x, z] of [
    [6, 14],
    [9, 11],
    [10, 7],
    [14, 7],
    [10, 3],
    [14, 13],
  ] as const)
    must(y, { do: "build", kind: "pylon", x, y: z, dir: 0 });
}
/** Runs the yard on a tick at a time, each piece kept in what it works on and what it finishes taken away at once, as a line would: how many it finished, and how many it was handed. */
function run(
  y: F.Yard,
  at: readonly (readonly [number, F.Item])[],
  ticks: number,
): { finished: number; handed: number } {
  const h = y.holders;
  let [finished, handed] = [0, 0];
  for (let t = 0; t < ticks; t++) {
    for (const [i, n] of at) {
      const r = F.holderOf(y, i);
      for (; F.held(h, r, n) < 4; handed++) F.put(h, r, n);
    }
    F.step(y);
    for (const [i] of at) {
      const r = F.holderOf(y, i);
      if (h.out[r] !== F.NONE) finished++;
      h.out[r] = F.NONE;
    }
  }
  return { finished, handed };
}

describe("real machines across plots", () => {
  test("a grade III breaker and still across a border and a powerhouse on a corner give each plot their share within a unit in every window, as each count adds up", () => {
    const machines = [
      {
        kind: "breaker",
        at: [11, 4],
        dir: 0,
        grade: 3,
        feed: SALVAGE,
        tiles: [
          [0, 2],
          [1, 2],
        ],
      },
      {
        kind: "still",
        at: [12, 15],
        dir: 1,
        grade: 3,
        feed: TAR,
        tiles: [
          [3, 6],
          [2, 3],
        ],
      },
      {
        kind: "powerhouse",
        at: [11, 9],
        dir: 0,
        grade: 1,
        feed: PITCH,
        tiles: [
          [0, 1],
          [1, 1],
          [2, 1],
          [3, 1],
        ],
      },
    ] as const;
    for (const m of machines) {
      const y = yardOn(FOUR);
      powered(y);
      must(y, {
        do: "build",
        kind: m.kind,
        x: m.at[0],
        y: m.at[1],
        dir: m.dir,
        ...(m.grade > 1 ? { grade: m.grade } : {}),
      });
      const i = F.at(y, m.at[0], m.at[1]);
      expect(F.litAt(y, i)).toBe(true);
      const layout: Layout = { name: m.kind, land: FOUR, kind: m.kind, at: m.at, tiles: m.tiles };
      // Every plot held high, so that no count is held at 0 or the most: a window's rise and its ground are what it was given.
      for (let p = 0; p < y.land.plots.length; p++) F.setLevel(y, p, 2900);
      // Filled once, so that what it is handed in a window is what it takes.
      run(y, [[i, m.feed]], 1);
      while (y.tick % F.SMOG.every !== 0) run(y, [[i, m.feed]], 1);
      for (let w = 0; w < 24; w++) {
        const before = Array.from(y.smog.level);
        const { finished, handed } = run(y, [[i, m.feed]], F.SMOG.every);
        const given = Array.from(y.smog.level, (v, p) => v - (before[p] ?? 0) + F.groundClears(y, p));
        // A breaker's and a still's 1 for each thing finished, a powerhouse's 4 for each piece of pitch it took.
        const made = m.kind === "powerhouse" ? 4 * handed : finished;
        expect([m.kind, w, sum(given), off(layout, given) <= 1]).toEqual([m.kind, w, made, true]);
        expect(given.every((v, p) => v >= 0 && (v === 0 || m.tiles.some(([q]) => q === p)))).toBe(true);
      }
    }
  });

  test("a piece across plots is slowed by the plot its own tile is on, and only by it", () => {
    // The breaker's own tile is on the yard (0); its smog goes to the meadow (1) too.
    for (const [slowed, pace, broken] of [
      [1, 1, 32],
      [0, 0.5, 16],
    ] as const) {
      const y = yardOn(FOUR);
      powered(y);
      must(y, { do: "build", kind: "breaker", x: 11, y: 4, dir: 0, grade: 3 });
      const i = F.at(y, 11, 4);
      expect([y.land.plot[i], smogTilesOn(y, i, 1)]).toEqual([0, 2]);
      while (y.tick % F.SMOG.every !== 1) run(y, [[i, SALVAGE]], 1);
      // Step 2 on the plot's own levels (`levelOn`): 1,250 on a plot of 120 tiles.
      F.setLevel(y, slowed, F.levelOn(y.land, slowed, 2000));
      y.smog.made.fill(0);
      run(y, [[i, SALVAGE]], 96);
      // Grade III breaks a thing every 3 ticks: 32 in 96 at full pace, 16 at half.
      expect([slowed, F.smogPace(y, i), sum(madeNow(y))]).toEqual([slowed, pace, broken]);
    }
  });
});

describe("its cards", () => {
  test("list a piece across plots on each, with its share, so the plots' cards add up to what it makes and to what is counted", () => {
    const y = yardOn(FOUR);
    powered(y);
    must(y, { do: "build", kind: "breaker", x: 11, y: 4, dir: 0, grade: 3 });
    must(y, { do: "build", kind: "breaker", x: 4, y: 4, dir: 0, grade: 3 });
    const i = F.at(y, 11, 4);
    const rate = F.smogRate(y, i);
    expect(rate).toBe(200);
    expect(F.smogSplit(y, i)).toEqual([
      { plot: 0, share: 0.5 },
      { plot: 1, share: 0.5 },
    ]);
    expect(F.smogSplit(y, F.at(y, 4, 4))).toEqual([{ plot: 0, share: 1 }]);
    expect([F.madeOn(y, 0), F.madeOn(y, 1), F.madeOn(y, 2)]).toEqual([300, 100, 0]);
    expect(F.smogSources(y, 0)).toEqual([{ kind: F.BREAKER, count: 2, across: 1, rate: 300 }]);
    expect(F.smogSources(y, 1)).toEqual([{ kind: F.BREAKER, count: 1, across: 1, rate: 100 }]);
    const each = new Float32Array(y.land.plots.length);
    F.madeInto(y, each);
    expect(Array.from(each)).toEqual([300, 100, 0, 0]);
    // A minute of it run. Each window is read a tick before it is counted, so a hundredth of what is
    // made (the last tick's) is not read: together the plots are read within that of what their cards
    // say. And each plot is counted up by its card's share of what was read, within half a unit a
    // window, however the turns fall.
    const fed = [
      [i, SALVAGE],
      [F.at(y, 4, 4), SALVAGE],
    ] as const;
    while (y.tick % F.SMOG.every !== 0) run(y, fed, 1);
    const minute = [0, 0];
    for (let w = 0; w < F.MINUTE / F.SMOG.every; w++) {
      run(y, fed, F.SMOG.every - 1);
      minute[0] = (minute[0] ?? 0) + (y.smog.made[0] ?? 0);
      minute[1] = (minute[1] ?? 0) + (y.smog.made[1] ?? 0);
      run(y, fed, 1);
    }
    const [read, cards] = [sum(minute), F.madeOn(y, 0) + F.madeOn(y, 1)];
    expect([read <= cards, read >= cards - Math.ceil(cards / F.SMOG.every) - 1]).toEqual([true, true]);
    const slack = (0.5 * F.MINUTE) / F.SMOG.every;
    expect(minute.map((v, p) => Math.abs(v - (read * F.madeOn(y, p)) / cards) <= slack)).toEqual([true, true]);
    expect(F.smogHint(y.open)).toContain(F.SPLIT_LINE);
  });
});

const ctx = (now: number): Ctx => ({
  now,
  player: { id: "p", guest: false },
  seed: 9,
  room: 0,
  awards: [],
  postcards: {},
});
const AT0 = 1_800_000_000_000;
const MINUTE_MS = 60_000;

/** A yard whose breakers III stand across the yard and the meadow, four of them, each fed from a full crate into a shut one. */
function crated(): F.Yard {
  const y = yardOn(FOUR);
  for (const [x, z] of [
    [5, 12],
    [7, 9],
    [8, 5],
    [8, 1],
  ] as const)
    must(y, { do: "build", kind: "pylon", x, y: z, dir: 0 });
  for (const z of [0, 3, 6, 8]) {
    must(y, { do: "build", kind: "crate", x: 10, y: z, dir: 0 });
    const r = F.holderOf(y, F.at(y, 10, z));
    for (let k = 0; k < y.open.crate; k++) F.put(y.holders, r, SALVAGE);
    must(y, { do: "build", kind: "breaker", x: 11, y: z, dir: 0, grade: 3 });
    must(y, { do: "build", kind: "belt", x: 13, y: z, dir: 0 });
    must(y, { do: "build", kind: "crate", x: 14, y: z, dir: 0 });
    must(y, { do: "crate", x: 14, y: z, open: false });
    if (!F.litAt(y, F.at(y, 11, z))) throw new Error("a breaker with no power");
  }
  y.history = [];
  return y;
}

describe("Leaf's copy and the page's", () => {
  test("a yard with breakers across a border, tended by Leaf across a day away and run on by the page tick by tick, gives one check all the way", () => {
    const start = crated();
    const text = F.encode(start);
    const leaf = F.decode(text, start.land);
    const page = F.decode(text, start.land);
    if (!leaf || !page) throw new Error("does not read back");
    leaf.at = AT0;
    leaf.seen = F.here(leaf);
    page.seen = F.here(page);
    const most = [0, 0];
    const marks = [
      ...Array.from({ length: 12 }, (_, m) => (m + 1) * MINUTE_MS),
      6 * 60 * MINUTE_MS,
      24 * 60 * MINUTE_MS,
    ];
    for (const after of marks) {
      // Leaf tends it in slices of any size; the page runs it on to Leaf's tick.
      for (let further = true; further;) {
        let left = 7777;
        further = F.FACTORY.tend?.(leaf, ctx(AT0 + after), () => left-- > 0) ?? false;
      }
      F.stepTo(page, leaf.tick);
      expect([after, F.check(page)]).toEqual([after, F.check(leaf)]);
      for (const p of [0, 1]) most[p] = Math.max(most[p] ?? 0, leaf.smog.level[p] ?? 0);
    }
    // Both plots smogged: 400 a minute each from the four, against the ground's 300.
    expect(most.every((v) => v > 0)).toBe(true);
  });
});

/**
 * 1D transport-line belt engine and per-tier belt grades (Grades 1 to 9 across Tiers 0 to 8):
 * exact throughput across straight lines, corners, tunnels, splitters, joiners, sorters, mixed
 * grades, closed rings, v13-to-v14 save migration, and live-vs-fresh determinism at high grades.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { bareLand } from "./land.ts";
import { bare, fill, ring } from "./ringyard.ts";
import { flatOut, must } from "./yards.ts";

const PLANK = F.item("plank");
const INGOT = F.item("ingot");
const GEAR = F.item("gear");

/** All 9 belt grades and their exact items/min rates. */
const EXPECTED_RATES = [150, 225, 300, 450, 600, 900, 1200, 1800, 2400] as const;

/** A tier-9 bare yard (all 9 belt grades + deep/wide tunnels unlocked), depot middle at (36, 8). */
function topYard(): F.Yard {
  return F.create({ land: bareLand(40, 17, [], [36, 8]), tier: 9, seed: 1 });
}

/** Keeps a crate at `(x, z)` stocked with `item` every tick, returning items/min delivered to `read()`. */
function measureRate(
  y: F.Yard,
  feeders: readonly (readonly [number, number, F.Item])[],
  read: () => number,
  warmup = 600,
  window = 600,
): number {
  const rows = feeders.map(([x, z, n]) => [F.holderOf(y, F.at(y, x, z)), n] as const);
  const topUp = (): void => {
    for (const [r, n] of rows) while ((y.holders.count[r] ?? 0) < 20) F.put(y.holders, r, n);
  };
  for (let t = 0; t < warmup; t++) {
    topUp();
    F.step(y);
  }
  const before = read();
  for (let t = 0; t < window; t++) {
    topUp();
    F.step(y);
  }
  return Math.round(((read() - before) * F.MINUTE) / window);
}

describe("per-tier belt grade ladder", () => {
  test("unlocks one carrier grade per tier (1..9 across tiers 0..8), while machines cap at 3 and gatherers at 4", () => {
    const lineGrades = Array.from({ length: 9 }, (_, tier) => {
      const open = F.openOf(F.goalsBelow(tier + 1));
      return F.highest(open, F.BELT);
    });
    expect(lineGrades).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const openAll = F.openOf(F.goalsBelow(10));
    expect(F.highest(openAll, F.MILL)).toBe(3);
    expect(F.highest(openAll, F.BENCH)).toBe(3);
    expect(F.highest(openAll, F.WORKSHOP)).toBe(3);
    expect(F.highest(openAll, F.GATHERER)).toBe(4);
    for (const kind of [F.BELT, F.TUNNEL, F.SPLITTER, F.JOINER, F.SORTER]) expect(F.highest(openAll, kind)).toBe(9);
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9].map((g) => F.carried(g))).toEqual([...EXPECTED_RATES]);
  });
});

describe("exact throughput across all 9 belt grades", () => {
  test("straight 33-tile belt hits exact carried(g) for grades 1..9", () => {
    for (let grade = 1; grade <= 9; grade++) {
      const y = topYard();
      must(y, { do: "build", kind: "crate", x: 1, y: 8, dir: 0 });
      for (let x = 2; x <= 34; x++) must(y, { do: "build", kind: "belt", x, y: 8, dir: 0, grade });
      expect([grade, flatOut(y, 1, 8)]).toEqual([grade, EXPECTED_RATES[grade - 1] ?? 0]);
    }
  });

  test("curved S-bend belt hits exact carried(g) for grades 1..9", () => {
    for (let grade = 1; grade <= 9; grade++) {
      const y = topYard();
      must(y, { do: "build", kind: "crate", x: 2, y: 4, dir: 0 });
      for (let x = 3; x <= 14; x++) must(y, { do: "build", kind: "belt", x, y: 4, dir: 0, grade });
      must(y, { do: "build", kind: "belt", x: 15, y: 4, dir: 1, grade });
      for (let z = 5; z <= 11; z++) must(y, { do: "build", kind: "belt", x: 15, y: z, dir: 1, grade });
      must(y, { do: "build", kind: "belt", x: 15, y: 12, dir: 0, grade });
      for (let x = 16; x <= 25; x++) must(y, { do: "build", kind: "belt", x, y: 12, dir: 0, grade });
      must(y, { do: "build", kind: "belt", x: 26, y: 12, dir: 3, grade });
      for (let z = 11; z >= 9; z--) must(y, { do: "build", kind: "belt", x: 26, y: z, dir: 3, grade });
      must(y, { do: "build", kind: "belt", x: 26, y: 8, dir: 0, grade });
      for (let x = 27; x <= 34; x++) must(y, { do: "build", kind: "belt", x, y: 8, dir: 0, grade });
      expect([grade, flatOut(y, 2, 4)]).toEqual([grade, EXPECTED_RATES[grade - 1] ?? 0]);
    }
  });

  test("tunnels of span 1, 3, and 12 hit exact carried(g) for grades 1..9", () => {
    for (const span of [1, 3, 12] as const) {
      for (let grade = 1; grade <= 9; grade++) {
        const y = topYard();
        must(y, { do: "build", kind: "crate", x: 1, y: 8, dir: 0 });
        for (let x = 2; x <= 9; x++) must(y, { do: "build", kind: "belt", x, y: 8, dir: 0, grade });
        must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 10, y: 8, dir: 0, span, grade }] }));
        for (let x = 10 + span + 2; x <= 34; x++) must(y, { do: "build", kind: "belt", x, y: 8, dir: 0, grade });
        expect([span, grade, flatOut(y, 1, 8)]).toEqual([span, grade, EXPECTED_RATES[grade - 1] ?? 0]);
      }
    }
  });

  test("splitter, joiner, and sorter pass-through hit exact carried(g) for grades 1..9", () => {
    for (const kind of ["splitter", "joiner", "sorter"] as const) {
      for (let grade = 1; grade <= 9; grade++) {
        const y = topYard();
        must(y, { do: "build", kind: "crate", x: 1, y: 8, dir: 0 });
        for (let x = 2; x <= 34; x++) must(y, { do: "build", kind: x === 16 ? kind : "belt", x, y: 8, dir: 0, grade });
        expect([kind, grade, flatOut(y, 1, 8)]).toEqual([kind, grade, EXPECTED_RATES[grade - 1] ?? 0]);
      }
    }
  });

  test("mixed-grade throttling: one slow piece of grade 1..8 caps a grade 9 line to carried(g)", () => {
    for (let slow = 1; slow <= 8; slow++) {
      for (const kind of ["belt", "splitter", "joiner", "sorter", "tunnel"] as const) {
        const y = topYard();
        must(y, { do: "build", kind: "crate", x: 1, y: 8, dir: 0 });
        if (kind === "tunnel") {
          for (let x = 2; x <= 14; x++) must(y, { do: "build", kind: "belt", x, y: 8, dir: 0, grade: 9 });
          must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 15, y: 8, dir: 0, span: 3, grade: slow }] }));
          for (let x = 20; x <= 34; x++) must(y, { do: "build", kind: "belt", x, y: 8, dir: 0, grade: 9 });
        } else {
          for (let x = 2; x <= 34; x++)
            must(y, { do: "build", kind: x === 16 ? kind : "belt", x, y: 8, dir: 0, grade: x === 16 ? slow : 9 });
        }
        expect([kind, slow, flatOut(y, 1, 8)]).toEqual([kind, slow, F.carried(slow)]);
      }
    }
  });
});

describe("high-speed junctions (Grades 6 to 9)", () => {
  test("grade 9 splitter splits 2,400/min evenly into 1,200 + 1,200 (2-way) and 800 + 800 + 800 (3-way)", () => {
    // 2-way split (straight + left)
    const y2 = topYard();
    must(y2, { do: "build", kind: "crate", x: 1, y: 8, dir: 0 });
    for (let x = 2; x <= 10; x++) must(y2, { do: "build", kind: "belt", x, y: 8, dir: 0, grade: 9 });
    must(y2, { do: "build", kind: "splitter", x: 11, y: 8, dir: 0, grade: 9 });
    // Straight arm to crate at (15, 8)
    for (let x = 12; x <= 14; x++) must(y2, { do: "build", kind: "belt", x, y: 8, dir: 0, grade: 9 });
    must(y2, { do: "build", kind: "crate", x: 15, y: 8, dir: 0 });
    must(y2, { do: "crate", x: 15, y: 8, open: false });
    // Left arm north to crate at (11, 4)
    for (let z = 7; z >= 5; z--) must(y2, { do: "build", kind: "belt", x: 11, y: z, dir: 3, grade: 9 });
    must(y2, { do: "build", kind: "crate", x: 11, y: 4, dir: 3 });
    must(y2, { do: "crate", x: 11, y: 4, open: false });
    const a2 = F.holderOf(y2, F.at(y2, 15, 8));
    const b2 = F.holderOf(y2, F.at(y2, 11, 4));
    // Keep bins drained so crates never fill (measure via depot? No, shut crates hold up to y.open.crate = 5000+)
    y2.open = { ...y2.open, crate: 100_000 };
    const total2 = measureRate(
      y2,
      [[1, 8, PLANK]],
      () => F.held(y2.holders, a2, PLANK) + F.held(y2.holders, b2, PLANK),
    );
    expect(total2).toBe(2400);
    expect(Math.abs(F.held(y2.holders, a2, PLANK) - F.held(y2.holders, b2, PLANK))).toBeLessThanOrEqual(2);

    // 3-way split (straight + left + right)
    const y3 = topYard();
    y3.open = { ...y3.open, crate: 100_000 };
    must(y3, { do: "build", kind: "crate", x: 1, y: 8, dir: 0 });
    for (let x = 2; x <= 10; x++) must(y3, { do: "build", kind: "belt", x, y: 8, dir: 0, grade: 9 });
    must(y3, { do: "build", kind: "splitter", x: 11, y: 8, dir: 0, grade: 9 });
    for (let x = 12; x <= 14; x++) must(y3, { do: "build", kind: "belt", x, y: 8, dir: 0, grade: 9 });
    must(y3, { do: "build", kind: "crate", x: 15, y: 8, dir: 0 });
    must(y3, { do: "crate", x: 15, y: 8, open: false });
    for (let z = 7; z >= 5; z--) must(y3, { do: "build", kind: "belt", x: 11, y: z, dir: 3, grade: 9 });
    must(y3, { do: "build", kind: "crate", x: 11, y: 4, dir: 3 });
    must(y3, { do: "crate", x: 11, y: 4, open: false });
    for (let z = 9; z <= 11; z++) must(y3, { do: "build", kind: "belt", x: 11, y: z, dir: 1, grade: 9 });
    must(y3, { do: "build", kind: "crate", x: 11, y: 12, dir: 1 });
    must(y3, { do: "crate", x: 11, y: 12, open: false });
    const c1 = F.holderOf(y3, F.at(y3, 15, 8));
    const c2 = F.holderOf(y3, F.at(y3, 11, 4));
    const c3 = F.holderOf(y3, F.at(y3, 11, 12));
    const total3 = measureRate(
      y3,
      [[1, 8, PLANK]],
      () => F.held(y3.holders, c1, PLANK) + F.held(y3.holders, c2, PLANK) + F.held(y3.holders, c3, PLANK),
    );
    expect(total3).toBe(2400);
    const counts3 = [F.held(y3.holders, c1, PLANK), F.held(y3.holders, c2, PLANK), F.held(y3.holders, c3, PLANK)];
    expect(Math.max(...counts3) - Math.min(...counts3)).toBeLessThanOrEqual(2);
  });

  test("grade 9 joiner merges 2 belts and 3 belts fairly at full 2,400/min, and merges crate + belt fairly", () => {
    // 2 belts (planks from back, ingots from left) into grade 9 joiner -> depot
    const y2 = topYard();
    must(y2, { do: "build", kind: "crate", x: 1, y: 8, dir: 0 });
    for (let x = 2; x <= 14; x++) must(y2, { do: "build", kind: "belt", x, y: 8, dir: 0, grade: 9 });
    must(y2, { do: "build", kind: "crate", x: 15, y: 2, dir: 1 });
    for (let z = 3; z <= 7; z++) must(y2, { do: "build", kind: "belt", x: 15, y: z, dir: 1, grade: 9 });
    must(y2, { do: "build", kind: "joiner", x: 15, y: 8, dir: 0, grade: 9 });
    for (let x = 16; x <= 34; x++) must(y2, { do: "build", kind: "belt", x, y: 8, dir: 0, grade: 9 });
    let p0 = 0;
    let i0 = 0;
    const rate2 = measureRate(
      y2,
      [
        [1, 8, PLANK],
        [15, 2, INGOT],
      ],
      () => {
        if (p0 === 0 && (y2.depot[PLANK] ?? 0) > 0) {
          p0 = y2.depot[PLANK] ?? 0;
          i0 = y2.depot[INGOT] ?? 0;
        }
        return (y2.depot[PLANK] ?? 0) + (y2.depot[INGOT] ?? 0);
      },
    );
    expect(rate2).toBe(2400);
    expect(Math.abs((y2.depot[PLANK] ?? 0) - p0 - ((y2.depot[INGOT] ?? 0) - i0))).toBeLessThanOrEqual(2);

    // 3 belts (planks, ingots, gears) into grade 9 joiner -> depot
    const y3 = topYard();
    must(y3, { do: "build", kind: "crate", x: 1, y: 8, dir: 0 });
    for (let x = 2; x <= 14; x++) must(y3, { do: "build", kind: "belt", x, y: 8, dir: 0, grade: 9 });
    must(y3, { do: "build", kind: "crate", x: 15, y: 2, dir: 1 });
    for (let z = 3; z <= 7; z++) must(y3, { do: "build", kind: "belt", x: 15, y: z, dir: 1, grade: 9 });
    must(y3, { do: "build", kind: "crate", x: 15, y: 14, dir: 3 });
    for (let z = 13; z >= 9; z--) must(y3, { do: "build", kind: "belt", x: 15, y: z, dir: 3, grade: 9 });
    must(y3, { do: "build", kind: "joiner", x: 15, y: 8, dir: 0, grade: 9 });
    for (let x = 16; x <= 34; x++) must(y3, { do: "build", kind: "belt", x, y: 8, dir: 0, grade: 9 });
    let s3: [number, number, number] | null = null;
    const rate3 = measureRate(
      y3,
      [
        [1, 8, PLANK],
        [15, 2, INGOT],
        [15, 14, GEAR],
      ],
      () => {
        if (!s3 && (y3.depot[PLANK] ?? 0) > 0) s3 = [y3.depot[PLANK] ?? 0, y3.depot[INGOT] ?? 0, y3.depot[GEAR] ?? 0];
        return (y3.depot[PLANK] ?? 0) + (y3.depot[INGOT] ?? 0) + (y3.depot[GEAR] ?? 0);
      },
    );
    expect(rate3).toBe(2400);
    const d3 = [
      (y3.depot[PLANK] ?? 0) - (s3?.[0] ?? 0),
      (y3.depot[INGOT] ?? 0) - (s3?.[1] ?? 0),
      (y3.depot[GEAR] ?? 0) - (s3?.[2] ?? 0),
    ];
    expect(Math.max(...d3) - Math.min(...d3)).toBeLessThanOrEqual(3);

    // Direct crate at back + belt from left into grade 9 joiner -> depot
    const ycb = topYard();
    must(ycb, { do: "build", kind: "crate", x: 14, y: 8, dir: 0 });
    must(ycb, { do: "build", kind: "crate", x: 15, y: 2, dir: 1 });
    for (let z = 3; z <= 7; z++) must(ycb, { do: "build", kind: "belt", x: 15, y: z, dir: 1, grade: 9 });
    must(ycb, { do: "build", kind: "joiner", x: 15, y: 8, dir: 0, grade: 9 });
    for (let x = 16; x <= 34; x++) must(ycb, { do: "build", kind: "belt", x, y: 8, dir: 0, grade: 9 });
    let cb0: [number, number] | null = null;
    const rateCB = measureRate(
      ycb,
      [
        [14, 8, PLANK],
        [15, 2, INGOT],
      ],
      () => {
        if (!cb0 && (ycb.depot[PLANK] ?? 0) > 0) cb0 = [ycb.depot[PLANK] ?? 0, ycb.depot[INGOT] ?? 0];
        return (ycb.depot[PLANK] ?? 0) + (ycb.depot[INGOT] ?? 0);
      },
    );
    expect(rateCB).toBe(2400);
    expect(
      Math.abs((ycb.depot[PLANK] ?? 0) - (cb0?.[0] ?? 0) - ((ycb.depot[INGOT] ?? 0) - (cb0?.[1] ?? 0))),
    ).toBeLessThanOrEqual(4);
  });

  test("grade 9 sorter routes mixed stream at full 2,400/min combined without misrouting", () => {
    const y = topYard();
    y.open = { ...y.open, crate: 100_000 };
    // Merge planks + ingots on a grade 9 joiner -> grade 9 belt -> grade 9 sorter (sorts plank left/north)
    must(y, { do: "build", kind: "crate", x: 1, y: 8, dir: 0 });
    for (let x = 2; x <= 8; x++) must(y, { do: "build", kind: "belt", x, y: 8, dir: 0, grade: 9 });
    must(y, { do: "build", kind: "crate", x: 9, y: 2, dir: 1 });
    for (let z = 3; z <= 7; z++) must(y, { do: "build", kind: "belt", x: 9, y: z, dir: 1, grade: 9 });
    must(y, { do: "build", kind: "joiner", x: 9, y: 8, dir: 0, grade: 9 });
    for (let x = 10; x <= 17; x++) must(y, { do: "build", kind: "belt", x, y: 8, dir: 0, grade: 9 });
    must(y, { do: "build", kind: "sorter", x: 18, y: 8, dir: 0, grade: 9 });
    must(y, { do: "sort", x: 18, y: 8, item: "plank" });
    // Sorted planks go left (north) to shut crate at (18, 3)
    for (let z = 7; z >= 4; z--) must(y, { do: "build", kind: "belt", x: 18, y: z, dir: 3, grade: 9 });
    must(y, { do: "build", kind: "crate", x: 18, y: 3, dir: 3 });
    must(y, { do: "crate", x: 18, y: 3, open: false });
    // Unsorted ingots go straight east to shut crate at (24, 8)
    for (let x = 19; x <= 23; x++) must(y, { do: "build", kind: "belt", x, y: 8, dir: 0, grade: 9 });
    must(y, { do: "build", kind: "crate", x: 24, y: 8, dir: 0 });
    must(y, { do: "crate", x: 24, y: 8, open: false });
    const plankBin = F.holderOf(y, F.at(y, 18, 3));
    const ingotBin = F.holderOf(y, F.at(y, 24, 8));
    const rate = measureRate(
      y,
      [
        [1, 8, PLANK],
        [9, 2, INGOT],
      ],
      () => F.held(y.holders, plankBin, PLANK) + F.held(y.holders, ingotBin, INGOT),
    );
    expect(rate).toBe(2400);
    expect([F.held(y.holders, plankBin, INGOT), F.held(y.holders, ingotBin, PLANK)]).toEqual([0, 0]);
  });

  test("wide-mouth Grade 9 tunnel conserves every item when both entrance and exit side-feed run into a blocked exit", () => {
    for (const span of [1, 3] as const) {
      const y = topYard();
      // Tunnel from (10, 8) east under `span` tiles -> far mouth at (10 + span + 1, 8), nothing ahead (blocked exit).
      must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 10, y: 8, dir: 0, span, grade: 9 }] }));
      const farX = 10 + span + 1;
      // Entrance crate at (9, 8) feeding planks; wide-exit side crate at (farX, 7) feeding ingots south into far mouth.
      must(y, { do: "build", kind: "crate", x: 9, y: 8, dir: 0 });
      must(y, { do: "build", kind: "crate", x: farX, y: 7, dir: 1 });
      const inCrate = F.holderOf(y, F.at(y, 9, 8));
      const sideCrate = F.holderOf(y, F.at(y, farX, 7));
      const totalEach = 10;
      for (let k = 0; k < totalEach; k++) {
        F.put(y.holders, inCrate, PLANK);
        F.put(y.holders, sideCrate, INGOT);
      }

      const countAll = (item: F.Item): number => {
        let sum = F.held(y.holders, inCrate, item) + F.held(y.holders, sideCrate, item);
        if (y.holders.out[inCrate] === item) sum++;
        if (y.holders.out[sideCrate] === item) sum++;
        if (y.item[F.at(y, 10, 8)] === item) sum++;
        if (y.item[F.at(y, farX, 8)] === item) sum++;
        const tRow = F.tunnelOf(y, F.at(y, 10, 8));
        for (let u = 0; u < span; u++) if (y.tunnels.under[tRow * F.SPAN_MOST + u] === item) sum++;
        return sum;
      };

      for (let t = 0; t < 20; t++) {
        F.step(y);
        expect([span, t, countAll(PLANK), countAll(INGOT)]).toEqual([span, t, totalEach, totalEach]);
      }
      // Both inputs loaded into the tunnel without overwriting each other.
      expect(y.item[F.at(y, farX, 8)]).toBe(INGOT);
      expect(y.item[F.at(y, 10, 8)]).toBe(PLANK);
    }
  });
});

describe("closed belt loops at low and high grades", () => {
  test("full closed loop stays stationary and half-full loop circulates without losing or duplicating items", () => {
    for (const grade of [1, 5, 9] as const) {
      const yFull = topYard();
      const fullTiles = ring(yFull, 2, 2, 11, 11);
      for (const i of fullTiles) yFull.grade[i] = grade;
      fill(yFull, fullTiles);
      const before = fullTiles.map((i) => `${yFull.item[i]}:${yFull.prog[i]}`).join(" ");
      for (let t = 0; t < 300; t++) F.step(yFull);
      expect(fullTiles.map((i) => `${yFull.item[i]}:${yFull.prog[i]}`).join(" ")).toBe(before);

      const yHalf = bare();
      const halfTiles = ring(yHalf, 2, 2, 11, 11);
      for (const i of halfTiles) yHalf.grade[i] = grade;
      for (let k = 0; k < halfTiles.length; k += 2) {
        const i = halfTiles[k] ?? 0;
        yHalf.item[i] = k === 0 ? INGOT : PLANK;
        yHalf.prog[i] = 0;
      }
      F.changed(yHalf);
      for (let t = 0; t < 197; t++) F.step(yHalf);
      const countAfter = halfTiles.filter((i) => yHalf.item[i] !== F.NONE).length;
      const ingotIndex = halfTiles.findIndex((i) => yHalf.item[i] === INGOT);
      expect(countAfter).toBe(halfTiles.length / 2);
      expect(ingotIndex).toBeGreaterThan(0);
    }
  });

  test("a belt ring with an external side feeder keeps every item on the ring and never writes to tile 0", () => {
    for (const grade of [1, 9] as const) {
      const y = topYard();
      const tiles = ring(y, 2, 2, 11, 11);
      for (const i of tiles) y.grade[i] = grade;
      // Empty external side-feeding crate pointing south into (5, 2) on the top edge of the ring.
      must(y, { do: "build", kind: "crate", x: 5, y: 1, dir: 1 });
      fill(y, tiles);
      for (let t = 0; t < 60; t++) F.step(y);
      expect(tiles.filter((i) => y.item[i] !== F.NONE).length).toBe(tiles.length);
      expect(y.item[0]).toBe(F.NONE);

      // Half-full ring with a stocked external side crate fills cleanly up to the ring capacity without losing items.
      const yFeed = topYard();
      const feedTiles = ring(yFeed, 2, 2, 11, 11);
      for (const i of feedTiles) yFeed.grade[i] = grade;
      must(yFeed, { do: "build", kind: "crate", x: 5, y: 1, dir: 1 });
      const crateRow = F.holderOf(yFeed, F.at(yFeed, 5, 1));
      for (let k = 0; k < 25; k++) F.put(yFeed.holders, crateRow, INGOT);
      for (let k = feedTiles.length / 2; k < feedTiles.length; k++) {
        const i = feedTiles[k] ?? 0;
        yFeed.item[i] = PLANK;
        yFeed.prog[i] = 0;
      }
      F.changed(yFeed);
      for (let t = 0; t < 200; t++) F.step(yFeed);
      const onRing = feedTiles.filter((i) => yFeed.item[i] !== F.NONE).length;
      const inCrate = (yFeed.holders.count[crateRow] ?? 0) + (yFeed.holders.out[crateRow] === F.NONE ? 0 : 1);
      expect(onRing + inCrate).toBe(feedTiles.length / 2 + 25);
      expect(onRing).toBeGreaterThan(feedTiles.length / 2 + 10);
      expect(yFeed.item[0]).toBe(F.NONE);
    }
  });

  test("long serpentine belt (> 1,500 tiles) does not overflow headroom and transfers items normally", () => {
    const land = bareLand(60, 35, [], [58, 33]);
    const y = F.create({ land, tier: 8, seed: 1 });
    // Build a 1,566-tile serpentine belt (54 cols x 29 rows) fed by a stocked crate at (1, 1).
    must(y, { do: "build", kind: "crate", x: 1, y: 1, dir: 0 });
    const srcRow = F.holderOf(y, F.at(y, 1, 1));
    for (let k = 0; k < 50; k++) F.put(y.holders, srcRow, PLANK);
    let count = 0;
    for (let row = 0; row < 29; row++) {
      const z = 1 + row;
      const right = row % 2 === 0;
      for (let c = 0; c < 54; c++) {
        const x = right ? 2 + c : 55 - c;
        const atEnd = c === 53 && row < 28;
        const dir = atEnd ? 1 : right ? 0 : 2;
        must(y, { do: "build", kind: "belt", x, y: z, dir, grade: 1 });
        count++;
      }
    }
    expect(count).toBe(1566);
    for (let t = 0; t < 40; t++) F.step(y);
    const leftInCrate = (y.holders.count[srcRow] ?? 0) + (y.holders.out[srcRow] === F.NONE ? 0 : 1);
    expect(50 - leftInCrate).toBeGreaterThanOrEqual(9);
  });

  test("wide-mouth tunnel with both entrance and exit side feeds stays capped at carried(grade)", () => {
    for (const grade of [8, 9] as const) {
      const y = topYard();
      must(y, { do: "build", kind: "crate", x: 4, y: 8, dir: 0 });
      must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 8, dir: 0, span: 1, grade }] }));
      must(y, { do: "build", kind: "crate", x: 7, y: 7, dir: 1 });
      must(y, { do: "build", kind: "crate", x: 8, y: 8, dir: 0 });
      must(y, { do: "crate", x: 8, y: 8, open: false });

      const inRow = F.holderOf(y, F.at(y, 4, 8));
      const sideRow = F.holderOf(y, F.at(y, 7, 7));
      const outRow = F.holderOf(y, F.at(y, 8, 8));
      for (let k = 0; k < 1500; k++) {
        F.put(y.holders, inRow, PLANK);
        F.put(y.holders, sideRow, INGOT);
      }
      for (let t = 0; t < 30; t++) F.step(y);
      const start = y.holders.count[outRow] ?? 0;
      const windowTicks = F.MINUTE / 4;
      for (let t = 0; t < windowTicks; t++) F.step(y);
      const delivered = (y.holders.count[outRow] ?? 0) - start;
      expect(delivered).toBe(F.carried(grade) / 4);
    }
  });
});

describe("v14 save format, v13 migration, and live-vs-fresh determinism", () => {
  test("a v13 save with grade 4 lines (600/min, the Star look) reads them as grade 8, the Star look now, while grade 4 gatherers stay at grade 4", () => {
    const y = topYard();
    must(y, { do: "build", kind: "belt", x: 4, y: 8, dir: 0, grade: 4 });
    must(y, { do: "build", kind: "splitter", x: 5, y: 8, dir: 0, grade: 4 });
    must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 6, y: 8, dir: 0, span: 2, grade: 4 }] }));
    must(y, { do: "saveBlueprint", slot: 0, tiles: F.within(y, 4, 8, 9, 8) });
    // Put a plank at 15/24 (exact 5/8 in v13 encoding, bit 7 clear)
    y.item[F.at(y, 4, 8)] = PLANK;
    y.prog[F.at(y, 4, 8)] = 15;
    // Simulate a v13 save (v = 13) carrying grade 4 line pieces
    const parsed: unknown = JSON.parse(F.encode(y));
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("expected object");
    const rec: Record<string, unknown> = Object.fromEntries(Object.entries(parsed));
    expect(rec.v).toBe(F.TRANSPORT);
    // Decoded as v14, grade 4 stays grade 4 (450/min)
    const as14 = F.decode(JSON.stringify(rec), y.land);
    expect(as14?.grade[F.at(y, 4, 8)]).toBe(4);
    expect(as14?.grade[F.at(y, 5, 8)]).toBe(4);
    expect(as14?.grade[F.at(y, 6, 8)]).toBe(4);
    expect(as14?.prog[F.at(y, 4, 8)]).toBe(15);
    // Decoded as v13, grade 4 lines go to grade 8 (1,800/min, drawn as old grade 4 was)
    const as13 = F.decode(JSON.stringify({ ...rec, v: F.FOURTH }), y.land);
    if (!as13) throw new Error("v13 did not decode");
    expect([
      as13.grade[F.at(as13, 4, 8)],
      as13.grade[F.at(as13, 5, 8)],
      as13.grade[F.at(as13, 6, 8)],
      as13.grade[F.at(as13, 9, 8)],
      as13.prog[F.at(as13, 4, 8)],
    ]).toEqual([8, 8, 8, 8, 15]);
    const printGrades = F.piecesOf(as13.blueprints[0]?.pieces ?? new Uint16Array()).map((p) => p.grade);
    expect(printGrades).toEqual([8, 8, 8]);
  });

  test("high-speed grade 6..9 yard with tunnels, splitters, joiners, sorters, and wide-mouth sideloading ticks identically live vs fresh", () => {
    const y = topYard();
    // Feeders into a grade 9 joiner -> grade 8 tunnel (with grade 6 sideload at exit!) -> grade 9 splitter -> grade 7 sorter -> depot
    must(y, { do: "build", kind: "crate", x: 1, y: 8, dir: 0 });
    for (let x = 2; x <= 6; x++) must(y, { do: "build", kind: "belt", x, y: 8, dir: 0, grade: 9 });
    must(y, { do: "build", kind: "crate", x: 7, y: 3, dir: 1 });
    for (let z = 4; z <= 7; z++) must(y, { do: "build", kind: "belt", x: 7, y: z, dir: 1, grade: 7 });
    must(y, { do: "build", kind: "joiner", x: 7, y: 8, dir: 0, grade: 9 });
    for (let x = 8; x <= 10; x++) must(y, { do: "build", kind: "belt", x, y: 8, dir: 0, grade: 8 });
    must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 11, y: 8, dir: 0, span: 3, grade: 8 }] }));
    // Wide-mouth sideload into far mouth at (15, 8) from north
    must(y, { do: "build", kind: "crate", x: 15, y: 4, dir: 1 });
    for (let z = 5; z <= 7; z++) must(y, { do: "build", kind: "belt", x: 15, y: z, dir: 1, grade: 6 });
    for (let x = 16; x <= 20; x++) must(y, { do: "build", kind: "belt", x, y: 8, dir: 0, grade: 9 });
    must(y, { do: "build", kind: "splitter", x: 21, y: 8, dir: 0, grade: 9 });
    for (let x = 22; x <= 27; x++) must(y, { do: "build", kind: "belt", x, y: 8, dir: 0, grade: 9 });
    must(y, { do: "build", kind: "sorter", x: 28, y: 8, dir: 0, grade: 7 });
    must(y, { do: "sort", x: 28, y: 8, item: "plank" });
    for (let x = 29; x <= 34; x++) must(y, { do: "build", kind: "belt", x, y: 8, dir: 0, grade: 9 });
    for (let z = 7; z >= 6; z--) must(y, { do: "build", kind: "belt", x: 28, y: z, dir: 3, grade: 4 });
    must(y, { do: "build", kind: "belt", x: 28, y: 5, dir: 0, grade: 4 });
    for (let x = 29; x <= 34; x++) must(y, { do: "build", kind: "belt", x, y: 5, dir: 0, grade: 2 });
    must(y, { do: "build", kind: "belt", x: 35, y: 5, dir: 1, grade: 2 });
    must(y, { do: "build", kind: "belt", x: 35, y: 6, dir: 1, grade: 2 });

    for (const [x, z, n] of [
      [1, 8, PLANK],
      [7, 3, INGOT],
      [15, 4, GEAR],
    ] as const) {
      const r = F.holderOf(y, F.at(y, x, z));
      for (let k = 0; k < 200; k++) F.put(y.holders, r, n);
    }

    // Run 60 ticks, then check live vs fresh tick-for-tick over 120 ticks
    for (let t = 0; t < 60; t++) F.step(y);
    let fresh = F.decode(F.encode(y), y.land);
    if (!fresh) throw new Error("failed to decode high-speed yard");
    expect(F.check(fresh)).toBe(F.check(y));
    for (let t = 1; t <= 120; t++) {
      F.step(y);
      F.step(fresh);
      expect([t, F.check(fresh)]).toEqual([t, F.check(y)]);
      if (t % 25 === 0) {
        const re = F.decode(F.encode(y), y.land);
        if (!re) throw new Error("re-decode failed");
        fresh = re;
      }
    }
    expect((y.depot[PLANK] ?? 0) + (y.depot[INGOT] ?? 0) + (y.depot[GEAR] ?? 0)).toBeGreaterThan(100);
  });
});

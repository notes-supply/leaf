/**
 * A yard saved and read back plays on as the yard it was kept from (`codec.ts`): whatever the tick
 * keeps for itself (the plumbing, which tiles wait) is worked out again from what is kept, and changes
 * nothing. Yards of every shape, with rings and without: staged yards, the generated one, tier 7's ring
 * of growers, tier 8's launch yard (charged cells crossing beats, kept between them), tier 9's foundry
 * yard (blast furnaces holding steel and slag ready, kept between them), rings built at random with crates, splitters, sorters, joiners and tunnels, and Sol's ring
 * of a splitter taking things in by a side and a shut crate off it. Each is run to a tick picked at
 * random, kept and read back, and both run on, one check each tick, for 2,000 ticks, the copy kept and
 * read back again every 1 to 31 ticks, as a yard away is run a slice at a time; at the end the two keep
 * the same text. Then again from another tick. And fast tunnels whose far mouths take turns, small and
 * built at random, read back every tick. Any engine the yards hand on by must keep this.
 */
import { expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { foundryYard } from "./foundryyard.ts";
import { beforeReach } from "./goals.ts";
import { ringOfGrowers } from "./growers.ts";
import { bareLand } from "./land.ts";
import { crate, fill, put, run } from "./launch.ts";
import { launchYard } from "./launchyard.ts";
import { rng } from "./random.ts";
import { randomRing } from "./randomring.ts";
import { bare } from "./ringyard.ts";
import { generated, must, staged } from "./yards.ts";

/** The way from one tile to the next beside it. */
const dirTo = ([x, z]: readonly number[], [a = 0, b = 0]: readonly number[]): number =>
  a > (x ?? 0) ? 0 : b > (z ?? 0) ? 1 : a < (x ?? 0) ? 2 : 3;

/** Sol's ring (tier 7's third review): a splitter taking things in by a side, a shut crate off a splitter put first, full but for a tile. */
function solsRing(): F.Yard {
  const y = bare();
  const set = (kind: string, x: number, z: number, dir: number): void => must(y, { do: "build", kind, x, y: z, dir });
  const path = (points: readonly (readonly [number, number])[]): void =>
    points.slice(0, -1).forEach((p, n) => set("belt", p[0], p[1], dirTo(p, points[n + 1] ?? p)));
  path([
    [3, 1],
    [3, 2],
    [3, 3],
    [3, 4],
    [3, 5],
    [4, 5],
    [5, 5],
  ]);
  set("splitter", 5, 5, 0);
  F.setIn(y, 5, 5, 1, true);
  F.setFirst(y, 5, 5, 0);
  path([
    [6, 5],
    [7, 5],
    [8, 5],
    [9, 5],
  ]);
  set("splitter", 7, 5, 0);
  set("crate", 7, 4, 3);
  F.setOpen(y, 7, 4, false);
  F.setFirst(y, 7, 5, 1);
  path([
    [5, 6],
    [6, 6],
    [7, 6],
    [8, 6],
    [9, 6],
    [9, 5],
  ]);
  path([
    [9, 5],
    [9, 4],
    [9, 3],
    [8, 3],
    [7, 3],
    [6, 3],
    [5, 3],
    [5, 4],
    [5, 5],
  ]);
  for (let i = 0; i < y.kind.length; i++)
    if (F.carries(y.kind[i] ?? F.NONE) && i !== F.at(y, 5, 6)) {
      y.item[i] = F.item("plank");
      y.prog[i] = 8;
    }
  F.changed(y);
  return y;
}

/** A copy of a yard kept and read back. */
function readBack(y: F.Yard): F.Yard {
  const copy = F.decode(F.encode(y), y.land);
  if (!copy) throw new Error("the yard does not read back");
  return copy;
}

/**
 * Runs on a yard and a copy of it read back, the copy read back again after each `every()` ticks: the
 * first tick their checks differ, or -1; or -2 where they run alike but do not keep the same text.
 */
function apart(y: F.Yard, ticks: number, every: () => number): number {
  let copy = readBack(y);
  let next = every();
  for (let k = 1; k <= ticks; k++) {
    if (k === next) {
      copy = readBack(copy);
      next = k + every();
    }
    F.step(y);
    F.step(copy);
    if (F.check(y) !== F.check(copy)) return y.tick;
  }
  return F.encode(y) === F.encode(copy) ? -1 : -2;
}

const SHAPES: readonly [string, () => F.Yard][] = [
  ["staged mid", () => staged("mid")],
  ["staged large", () => staged("large")],
  ["generated", () => beforeReach(generated().y)],
  ["tier 7's ring of growers", ringOfGrowers],
  ["tier 8's launch yard, charged cells crossing beats", launchYard],
  ["tier 9's foundry yard, a furnace's slag beside its steel", () => foundryYard(true)],
  ["Sol's ring", solsRing],
  ...Array.from({ length: 12 }, (_, k): [string, () => F.Yard] => [`random ring ${k + 1}`, () => randomRing(k + 1).y]),
];

test("a yard kept and read back at any tick plays on as the yard it was kept from, every tick, rings or not", () => {
  const r = rng(7);
  const seen = SHAPES.map(([name, make]) => {
    const y = make();
    const at: number[] = [];
    for (let time = 0; time < 2; time++) {
      const until = y.tick + 1 + Math.floor(r() * 400);
      while (y.tick < until) F.step(y);
      at.push(apart(y, 2000, () => 1 + Math.floor(r() * 31)));
    }
    return `${name}: ${at.join(" ")}`;
  });
  expect(seen).toEqual(SHAPES.map(([name]) => `${name}: -1 -1`));
}, 120_000);

/**
 * A crate behind a slow belt and a fast one, into a fast tunnel whose far mouth takes turns (a belt
 * comes into its side): the far mouth has nowhere to hand on, so it is stuck from the first thing that
 * reaches it, while things still come into the tunnel behind it.
 */
function farTurns(o: { grade: number; span: number; feed: number; planks: number; sides: number }): F.Yard {
  const y = F.create({ land: bareLand(20, 9, [], [17, 4]), tier: F.TIERS.length, seed: 1 });
  y.done = [...F.ALL_GOALS];
  F.reopen(y);
  const far = 6 + o.span;
  must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 5, y: 4, dir: 0, span: o.span, grade: o.grade }] }));
  must(y, { do: "build", kind: "belt", x: 4, y: 4, dir: 0, grade: o.grade });
  must(y, { do: "build", kind: "belt", x: 3, y: 4, dir: 0, grade: o.feed });
  must(y, { do: "build", kind: "crate", x: 2, y: 4, dir: 0 });
  must(y, { do: "build", kind: "belt", x: far, y: 3, dir: 1, grade: o.grade });
  if (o.sides > 1) must(y, { do: "build", kind: "belt", x: far, y: 5, dir: 3, grade: o.grade });
  for (let k = 0; k < o.planks; k++) F.put(y.holders, y.row[F.at(y, 2, 4)] ?? -1, F.item("plank"));
  return y;
}

test("a fast tunnel whose far mouth takes turns runs on alike read back every tick, while things come in behind it", () => {
  // The smallest: two planks, the second coming in while the first is stuck in the far mouth.
  const smallest = farTurns({ grade: 6, span: 1, feed: 1, planks: 2, sides: 1 });
  const r = rng(11);
  const pick = (n: number): number => Math.floor(r() * n);
  const seen = [
    smallest,
    ...Array.from({ length: 24 }, () =>
      farTurns({ grade: 6 + pick(4), span: 1 + pick(3), feed: 1 + pick(3), planks: 2 + pick(12), sides: 1 + pick(2) }),
    ),
  ].map((y) => apart(y, 200, () => 1));
  expect(seen).toEqual(seen.map(() => -1));
});

/**
 * A crate behind a fast tunnel; past its far mouth a splitter sends half down a slow belt to the depot
 * and half round a loop back into the way-in mouth's south side. The way-in mouth is fast and more than
 * one thing hands into it, and the belt into its side comes before the tunnel in the tick's order (the
 * loop brings it round): refused while the tunnel is full, it steps again each tick.
 */
function loopBack(o: { grade: number; span: number; drain: number }): F.Yard {
  const y = F.create({ land: bareLand(24, 12, [], [21, 5]), tier: F.TIERS.length, seed: 1 });
  y.done = [...F.ALL_GOALS];
  F.reopen(y);
  const b = (kind: string, x: number, z: number, dir: number, grade = o.grade): void =>
    must(y, { do: "build", kind, x, y: z, dir, grade });
  const far = 7 + o.span;
  must(y, F.writeAct({ do: "lay", legs: [{ tunnel: true, x: 6, y: 5, dir: 0, span: o.span, grade: o.grade }] }));
  must(y, { do: "build", kind: "crate", x: 5, y: 5, dir: 0 });
  b("splitter", far + 1, 5, 0);
  for (let x = far + 2; x < 20; x++) b("belt", x, 5, 0, o.drain);
  b("belt", far + 1, 6, 1);
  for (let x = far + 1; x > 6; x--) b("belt", x, 7, 2);
  b("belt", 6, 7, 3);
  b("belt", 6, 6, 3);
  for (let k = 0; k < 400; k++) F.put(y.holders, y.row[F.at(y, 5, 5)] ?? -1, F.item("plank"));
  return y;
}

test("a fast way-in mouth fed from behind and by a loop into its side runs on alike read back every tick", () => {
  const r = rng(13);
  const pick = (n: number): number => Math.floor(r() * n);
  const seen = [
    loopBack({ grade: 6, span: 1, drain: 1 }),
    ...Array.from({ length: 8 }, () => loopBack({ grade: 6 + pick(4), span: 1 + pick(3), drain: 1 + pick(2) })),
  ].map((y) => apart(y, 300, () => 1));
  expect(seen).toEqual(seen.map(() => -1));
});

// Run empty through a stamp wrap, feed across the next wrap and refill after the beat.
// A yard just read back has no memory of which lines were empty.
for (const grade of [1, 4, F.TOP]) {
  test(`an empty grade ${grade} line wakes at a belt, a tunnel and a junction`, () => {
    const y = F.create({ land: bareLand(28, 16, [], [24, 8]), seed: 1, tier: F.TIERS.length });
    y.done = [...F.ALL_GOALS];
    F.reopen(y);
    const plank = F.item("plank");
    const source = crate(y, [4, 8], 0, plank, 0);
    run(y, [5, 8], 0, 3, grade);
    must(y, { do: "stand", pieces: [{ kind: "tunnel", x: 8, y: 8, dir: 0, span: 2, grade }] });
    put(y, "joiner", [12, 8], 0, grade);
    run(y, [13, 8], 0, 10, grade);
    for (let t = 0; t < F.MINUTE - 103; t++) F.step(y);
    const before = y.depot[plank] ?? 0;
    for (let t = 0; t < 240; t++) {
      if (t === 0 || t === 119) fill(y, source, plank, 3);
      const copy = readBack(y);
      F.step(y);
      F.step(copy);
      expect(F.check(y)).toBe(F.check(copy));
    }
    expect((y.depot[plank] ?? 0) - before).toBe(6);
  });
}

/**
 * The reactor and its generators (`heat.ts`, `content/reactor.ts`): a burning reactor's heat is power only where a
 * generator beside it takes it; each burning reactor beside it adds as much again; one whose heat nobody takes runs
 * hot and waits with its rod, and is no neighbour's; each rod leaves a spent rod, and one full of them begins no
 * other. All on a yard as it reads back.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { KIT } from "../src/wire.ts";
import { designYard } from "./designed.ts";

/** A yard with every goal below tier 10 done, the reactor's research too, and pylons from the depot along row 14. */
function reactorYard(): F.Yard {
  const y = designYard(10);
  for (const x of [35, 27, 19, 11]) {
    const did = F.build(y, F.kind("pylon"), x, 14, 0, Infinity, {});
    if (!did.ok) throw new Error(did.why);
  }
  return y;
}

/** Builds a piece for nothing, or throws why not. */
function put(y: F.Yard, kind: F.KindName, x: number, z: number, d: number): number {
  const did = F.build(y, F.kind(kind), x, z, d as F.Dir, Infinity, {});
  if (!did.ok) throw new Error(`${kind} at ${x}, ${z}: ${did.why}`);
  return F.at(y, x, z);
}

/** Puts fuel rods into a reactor's row. */
const fuel = (y: F.Yard, i: number, rods: number): void => {
  for (let k = 0; k < rods; k++) F.put(y.holders, F.holderOf(y, i), F.ROD);
};
const run = (y: F.Yard, ticks: number): void => {
  for (let t = 0; t < ticks; t++) F.step(y);
};
/** What each generator gave on the last tick, in power. */
const gives = (y: F.Yard, ...at: number[]): number[] => at.map((i) => F.generatorGives(KIT, y, i));
const line = (y: F.Yard, i: number): string | undefined => F.status(y, i)?.line;

describe("a reactor", () => {
  test("burns a rod for 3 minutes, its heat power only by the generator beside it: 1,000 a tick", () => {
    const y = reactorYard();
    const r = put(y, "reactor", 10, 10, 0);
    // A generator 2 by 3 against its east side.
    const g = put(y, "generator", 12, 10, 1);
    fuel(y, r, 3);
    run(y, 10);
    expect([gives(y, g), line(y, r), line(y, g)]).toEqual([
      [1000],
      "Burning a fuel rod. 2 rods wait.",
      "Making 1,000 power.",
    ]);
    // A rod lasts 1,800 ticks: then a spent rod waits at its front, and it takes the next.
    run(y, F.REACTOR_INFO.rodTicks - 9);
    const h = y.holders;
    const row = F.holderOf(y, r);
    expect([F.spentAt(KIT, y, row), F.held(h, row, F.ROD), h.work[row]]).toEqual([1, 1, F.REACTOR_INFO.rodTicks - 1]);
  });

  test("with a burning reactor beside it makes twice the heat a rod: two side by side, each with two generators, 4,000", () => {
    const y = reactorYard();
    const [a, b] = [put(y, "reactor", 10, 10, 0), put(y, "reactor", 13, 10, 0)];
    const g = [
      put(y, "generator", 7, 10, 1),
      put(y, "generator", 10, 7, 0),
      put(y, "generator", 15, 10, 1),
      put(y, "generator", 13, 7, 0),
    ];
    fuel(y, a, 1);
    fuel(y, b, 1);
    run(y, 10);
    const total = gives(y, ...g).reduce((s, v) => s + v, 0);
    expect(total).toBe(4000);
  });

  test("runs hot where nobody takes its heat, and waits with its rod: no neighbour of one that does", () => {
    const y = reactorYard();
    const hot = put(y, "reactor", 10, 10, 0);
    const cool = put(y, "reactor", 13, 10, 0);
    const g = put(y, "generator", 15, 10, 1);
    fuel(y, hot, 1);
    fuel(y, cool, 1);
    // Heat builds in the one with no generator until it is full, and its rod waits.
    run(y, 200);
    const row = F.holderOf(y, hot);
    const burnt = F.REACTOR_INFO.rodTicks - (y.holders.work[row] ?? 0);
    run(y, 100);
    expect([F.REACTOR_INFO.rodTicks - (y.holders.work[row] ?? 0), line(y, hot)]).toEqual([
      burnt,
      "Running hot: no generator takes its heat.",
    ]);
    // Its neighbour burns alone: its generator takes 1,000 a tick, and it is not running hot.
    expect([gives(y, g), line(y, cool)]).toEqual([[1000], "Burning a fuel rod."]);
  });

  test("a generator laid by one running hot gives out its stored heat, counting it down, then what it makes", () => {
    const y = reactorYard();
    const r = put(y, "reactor", 10, 10, 0);
    fuel(y, r, 2);
    run(y, 200);
    const g = put(y, "generator", 12, 10, 1);
    run(y, 1);
    // 240 stored, 6 taken a tick: 234 left, then 4 a tick over what the rod makes, 59 ticks.
    expect([gives(y, g), line(y, g)]).toEqual([
      [3000],
      "Making 3,000 power from stored heat: 6 seconds left, then 1,000.",
    ]);
    run(y, 30);
    expect(line(y, g)).toBe("Making 3,000 power from stored heat: 3 seconds left, then 1,000.");
    run(y, 30);
    expect([gives(y, g), line(y, g)]).toEqual([[1000], "Making 1,000 power."]);
  });

  test("begins no rod while it holds two spent rods, and says so", () => {
    const y = reactorYard();
    const r = put(y, "reactor", 10, 10, 0);
    const g = put(y, "generator", 12, 10, 1);
    fuel(y, r, 3);
    run(y, 2 * F.REACTOR_INFO.rodTicks + 5);
    expect([line(y, r), gives(y, g), F.held(y.holders, F.holderOf(y, r), F.ROD)]).toEqual([
      "Full of spent rods: nothing takes them.",
      [0],
      1,
    ]);
  });

  test("hands its spent rods out of its front onto a belt, and burns on: three rods, all burnt", () => {
    const y = reactorYard();
    const r = put(y, "reactor", 10, 10, 0);
    const g = put(y, "generator", 7, 10, 1);
    for (let x = 12; x <= 16; x++) F.build(y, F.BELT, x, 10, 0, Infinity, {});
    fuel(y, r, 3);
    run(y, 3 * F.REACTOR_INFO.rodTicks + 10);
    const row = F.holderOf(y, r);
    const onBelt = [12, 13, 14, 15, 16].filter((x) => y.item[F.at(y, x, 10)] === F.SPENT).length;
    expect([F.spentAt(KIT, y, row), onBelt, line(y, r), gives(y, g)]).toEqual([0, 3, "Cold: no fuel rods.", [0]]);
  });

  test("reads back as it stood, mid-burn, hot and with spent rods waiting, and runs on alike", () => {
    const y = reactorYard();
    const [a, b] = [put(y, "reactor", 10, 10, 0), put(y, "reactor", 13, 10, 0)];
    put(y, "generator", 15, 10, 1);
    fuel(y, a, 4);
    fuel(y, b, 4);
    run(y, F.REACTOR_INFO.rodTicks + 300);
    const text = F.encode(y);
    const back = F.decode(text, y.land);
    if (!back) throw new Error("does not read back");
    expect([F.check(back), F.encode(back)]).toEqual([F.check(y), text]);
    run(y, 500);
    run(back, 500);
    expect(F.check(back)).toBe(F.check(y));
  });

  test("a 2 by 2 block, each reactor with a generator on one outer edge and its belts on the other, gives 12,000 a tick, fed", () => {
    const y = reactorYard();
    // Two more pylons, so the block's lower half has power too.
    for (const [x, z] of [
      [17, 20],
      [28, 20],
    ] as const)
      put(y, "pylon", x, z, 0);
    // The upper two face north, the lower two south: each takes rods at a corner of its front and sends spent rods out
    // of its middle, each from and to a crate; each has a generator against its outer side.
    const block = [
      { at: [21, 17], d: 3, gen: [18, 17], out: -1 },
      { at: [24, 17], d: 3, gen: [26, 17], out: -1 },
      { at: [21, 20], d: 1, gen: [18, 20], out: 1 },
      { at: [24, 20], d: 1, gen: [26, 20], out: 1 },
    ] as const;
    const spent: number[] = [];
    const generators: number[] = [];
    const reactors: number[] = [];
    for (const { at, d, gen, out } of block) {
      const [x, z] = at;
      reactors.push(put(y, "reactor", x, z, d));
      generators.push(put(y, "generator", gen[0], gen[1], 1));
      const front = z + 2 * out;
      put(y, "belt", x, front, d);
      spent.push(put(y, "crate", x, front + out, d));
      F.setOpen(y, x, front + out, false);
      put(y, "belt", x + 1, front, (d + 2) % 4);
      const rods = put(y, "crate", x + 1, front + out, (d + 2) % 4);
      for (let k = 0; k < 4; k++) F.put(y.holders, F.holderOf(y, rods), F.ROD);
    }
    run(y, 60);
    const total = (): number => gives(y, ...generators).reduce((sum, g) => sum + g, 0);
    expect([total(), reactors.map((r) => line(y, r))]).toEqual([
      12_000,
      reactors.map(() => "Burning a fuel rod. 3 rods wait."),
    ]);
    // The power book counts the four generators' 12,000 as theirs.
    const book = F.powerSummary(y).gives.find((g) => g.kind === F.GENERATOR);
    expect([book?.giving, book?.gives]).toEqual([4, 12_000]);
    // The Items view counts a rod in and a spent rod out every 3 minutes for each.
    const [made, needed] = [F.counts(), F.counts()];
    F.flow(y, made, needed);
    expect([needed[F.ROD], made[F.SPENT]]).toEqual([4 / 3, 4 / 3]);
    // Two rods each, burnt one after another, every tick at 12,000; each spent rod carried off to its crate.
    let least = Infinity;
    for (let t = 0; t < 2 * F.REACTOR_INFO.rodTicks; t++) {
      F.step(y);
      least = Math.min(least, total());
    }
    expect([least, spent.map((c) => F.held(y.holders, F.holderOf(y, c), F.SPENT))]).toEqual([12_000, [2, 2, 2, 2]]);
  });
});

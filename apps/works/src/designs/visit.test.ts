import { expect, test } from "bun:test";

import * as F from "@sequoia-leaf/factory";

import { factoryYard, STANDS } from "../../test/factory-yard.ts";
import { factoryHall } from "../era.ts";
import { amended, atPiece, beltRun, preview } from "./layout.ts";
import { watchBox } from "./live.ts";

test("each commission changes the hall without changing the saved design", () => {
  const { y, gears } = factoryYard();
  const plan = F.designOf(y, gears);
  if (!plan) throw new Error("Missing gear line");
  const mark = F.designMark(plan);
  const halls = [7, 8, 9, 10, 11].map((tier) => {
    const open = F.openOf(F.goalsBelow(tier));
    const size = F.interiorSize(open, false);
    if (!size) throw new Error("Missing floor");
    const line = F.testInterior(open, F.inside(plan, size.w, size.h), false);
    expect(typeof line).not.toBe("string");
    expect(F.designMark(plan)).toBe(mark);
    return factoryHall(open.tier);
  });
  expect(halls).toEqual(["brick", "brass", "riveted", "glass", "glass"]);
});

test("the live view waits for supplies and power, follows a half clock and shows the actual exit stock", () => {
  const { y, gears } = factoryYard();
  const [x, z] = STANDS.gears[0];
  const [u, v] = STANDS.dark;
  const live = watchBox({ x: x + 1, y: z + 1 }, gears);
  const dark = watchBox({ x: u, y: v }, gears);
  const i = live.tile(y);
  const half = F.play(y, { do: "clock", tiles: [i], n: 1, d: 2, tick: y.tick }, 0);
  expect("refused" in half).toBe(false);
  expect(live.elapsed(y, 100)).toBe(0);
  F.stepTo(y, y.tick + 2);
  expect(live.elapsed(y, 100)).toBe(0);
  for (const a of [i, dark.tile(y)]) {
    const row = F.holderOf(y, a);
    for (const n of y.boxes.get(a)?.pace?.ins ?? []) for (let j = 0; j < 20; j++) F.put(y.holders, row, n);
  }
  dark.elapsed(y, 100);
  expect(dark.state(y)).toBe("unpowered");
  expect(live.state(y)).toBe("working");
  for (let n = 0; n < 40; n++) {
    F.stepTo(y, y.tick + 1);
    expect(live.elapsed(y, 60)).toBe(30);
    expect(live.elapsed(y, 40)).toBe(20);
    expect(live.elapsed(y, 40)).toBe(0);
    expect(dark.elapsed(y, 100)).toBe(0);
  }
  expect(live.waiting(y)).toEqual([{ item: F.item("gear"), count: 1 }]);
  expect(dark.waiting(y)).toEqual([{ item: F.item("gear"), count: 0 }]);
  const run = y.boxes.get(i);
  if (!run?.pace) throw new Error("No design");
  run.made[0] = run.pace.outMost[0] ?? 0;
  F.stepTo(y, y.tick + 1);
  expect(live.elapsed(y, 100)).toBe(0);
});

test("a belt run follows a clear path round a machine and its preview marks occupied tiles", () => {
  const open = F.openOf(F.goalsBelow(7));
  const bench: F.Piece = { kind: F.BENCH, x: 4, y: 3, dir: 0, recipe: F.item("gear"), span: 0 };
  const trial = F.testInterior(open, [bench], false);
  if (typeof trial === "string") throw new Error(trial);
  const y = trial.yard;
  const path = beltRun(y, { x: 2, y: 3 }, { x: 7, y: 3 }, 1);
  expect(path.length).toBeGreaterThan(5);
  expect(preview(y, path).blocked).toBe(false);
  expect(preview(y, [bench]).blocked).toBe(true);
  expect(preview(y, [bench], bench).blocked).toBe(false);
  const next = amended([bench], undefined, path);
  expect(atPiece(y, next, F.at(y, 4, 3))).toBe(bench);
  expect(amended(next, bench, [])).toEqual(path);
});

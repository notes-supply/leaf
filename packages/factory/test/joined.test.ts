import { expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { bareLand } from "./land.ts";
import { give, must } from "./yards.ts";

const land = bareLand(48, 18, [], [5, 6]);
const log = F.item("deadfall");
const plank = F.item("plank");

function mills(w: number, h: number, tier = 9): F.Yard {
  const y = F.create({ land, tier });
  for (let x = 2; x < w + 2; x++)
    for (let z = 2; z < h + 2; z++) must(y, { do: "build", kind: "mill", x, y: z, dir: 0 });
  return y;
}

function reopened(y: F.Yard): F.Yard {
  const text = F.encode(y);
  const back = F.decode(text, y.land);
  if (!back) throw new Error("Could not reopen the yard");
  expect(F.check(back)).toBe(F.check(y));
  expect(F.encode(back)).toBe(text);
  return back;
}

const join = { do: "joinMachines", x: 2, y: 2, on: true, id: "join" };
const split = { ...join, on: false, id: "split" };

test("Joining needs Machines II, matching pieces and a full rectangle", () => {
  const locked = mills(2, 1, 3);
  expect(give(locked, join)).toHaveProperty("refused");
  const y = mills(1, 1, 4);
  expect(give(y, join)).toHaveProperty("refused");
  must(y, { do: "build", kind: "bench", x: 3, y: 2, dir: 0 });
  expect(give(y, join)).toHaveProperty("refused");
  must(y, { do: "build", kind: "mill", x: 2, y: 3, dir: 0 });
  must(y, { do: "build", kind: "mill", x: 3, y: 3, dir: 0 });
  expect(give(y, join)).toHaveProperty("refused");
  must(y, { do: "remove", x: 3, y: 3 });
  must(y, { ...join, y: 3 });
  expect(y.joined.get(F.at(y, 2, 2))?.tiles).toHaveLength(2);
  expect(give(y, join)).toHaveProperty("refused");
  must(y, split);
  expect(y.joined.size).toBe(0);
});

test("Joining from any tile and undoing a split keep each grade, hold and unfinished job", () => {
  const y = mills(2, 2);
  const a = F.at(y, 2, 2),
    b = F.at(y, 3, 3);
  must(y, { do: "build", kind: "mill", x: 3, y: 3, grade: 2, dir: 3 });
  F.put(y.holders, F.holderOf(y, a), log, 3);
  const r = F.holderOf(y, b);
  F.put(y.holders, r, log, 1);
  y.holders.making[r] = plank;
  y.holders.work[r] = 7;
  y.holders.out[r] = plank;
  must(y, { ...join, x: 3, y: 3 });
  const back = reopened(y);
  expect(back.joined.get(a)).toBe(back.joined.get(b));
  expect(F.held(back.holders, F.machineRow(back, b), log)).toBe(4);
  must(back, split);
  must(back, { do: "undo", entry: "split", id: "again" });
  const here = reopened(back);
  expect(here.joined.size).toBe(4);
  must(here, { do: "redo", entry: "again", id: "apart" });
  expect(here.joined.size).toBe(0);
  expect(here.grade[b]).toBe(2);
  expect(here.dir[b]).toBe(3);
  expect(F.held(here.holders, F.holderOf(here, a), log)).toBe(3);
  const s = F.holderOf(here, b);
  expect(F.held(here.holders, s, log)).toBe(1);
  expect([here.holders.out[s], here.holders.work[s], here.holders.making[s]]).toEqual([plank, 7, plank]);
});

test("Raise moves each eligible Mill one grade for the quoted total even when the first is at the top", () => {
  const y = mills(3, 1);
  const a = F.at(y, 2, 2);
  const top = F.highest(y.open, F.MILL);
  expect(top).toBeGreaterThanOrEqual(3);
  const tiles = [a, a + 1, a + 2];
  must(y, { do: "build", kind: "mill", x: 2, y: 2, dir: 0, grade: top });
  must(y, { do: "build", kind: "mill", x: 4, y: 2, dir: 2, grade: 2 });
  F.put(y.holders, F.holderOf(y, a + 1), log, 3);
  must(y, join);
  F.step(y);
  const worked = y.holders.work[F.machineRow(y, a)];
  const quote = F.cardRaise(y, a);
  if (!quote) throw Error("The building can be raised");
  const price = F.price(F.MILL, 3) - F.price(F.MILL, 1);
  expect(quote.price).toBe(price);
  expect(F.cardRaise(y, a + 2)).toEqual(quote);
  const action = F.writeAct({ do: "upgrade", tiles: [a], ...quote });
  const command = F.readCommand({ ...action, tick: y.tick, id: "raise" });
  if (!command) throw Error("Raise did not read");
  y.till = 0;
  expect(F.play(y, command, price - 1)).toHaveProperty("refused");
  expect(give(y, { ...action, price: price - 1 })).toHaveProperty("refused");
  expect(tiles.map((t) => y.grade[t])).toEqual([top, 1, 2]);
  const did = F.play(y, command, price);
  if ("refused" in did) throw Error(did.why);
  expect(did.coins?.reduce((sum, c) => sum + c.amount, 0)).toBe(-price);
  expect(tiles.map((t) => y.grade[t])).toEqual([top, 2, 3]);
  expect(y.holders.work[F.machineRow(y, a)]).toBe(worked);
  expect(F.held(y.holders, F.machineRow(y, a), log)).toBe(3);
  expect(give(y, action)).toHaveProperty("refused");
  const back = reopened(y);
  must(back, { do: "undo", entry: "raise", id: "raised" });
  expect(tiles.map((t) => back.grade[t])).toEqual([top, 1, 2]);
  expect(back.joined.size).toBe(3);
  must(back, { do: "redo", entry: "raised" });
  expect(tiles.map((t) => back.grade[t])).toEqual([top, 2, 3]);
  const all = F.upgradePrice(back, tiles);
  must(back, { do: "upgrade", tiles, price: all });
  expect(tiles.map((t) => back.grade[t])).toEqual([top, top, top]);
  expect(F.cardRaise(back, a)).toBeNull();
});

test("Remove from any edge refunds the building once and Undo restores it joined and empty", () => {
  const y = mills(3, 2);
  const a = F.at(y, 2, 2);
  const b = F.at(y, 4, 3);
  must(y, { do: "build", kind: "mill", x: 4, y: 3, dir: 3, grade: 2 });
  const tiles = F.within(y, 2, 2, 4, 3);
  const grades = tiles.map((t) => y.grade[t]);
  const refund = tiles.reduce((sum, t) => sum + F.refundAt(y, t), 0);
  const spare = y.spare[F.MILL] ?? 0;
  const starters = tiles.filter((t) => y.free[t]).length;
  F.put(y.holders, F.holderOf(y, a), log, 3);
  y.holders.out[F.holderOf(y, b)] = plank;
  must(y, join);
  expect(F.refundAt(y, b)).toBe(refund);
  const did = give(y, { do: "remove", x: 4, y: 3, id: "removed" });
  if ("refused" in did) throw Error(did.why);
  expect(did.coins?.reduce((sum, c) => sum + c.amount, 0)).toBe(refund);
  expect(y.joined.size).toBe(0);
  expect(tiles.every((t) => y.kind[t] === F.NONE)).toBe(true);
  expect(y.spare[F.MILL]).toBe(spare + starters);
  const back = reopened(y);
  must(back, { do: "undo", entry: "removed", id: "restored" });
  expect(back.joined.get(b)?.tiles).toEqual(tiles);
  expect(tiles.map((t) => back.grade[t])).toEqual(grades);
  expect(back.dir[b]).toBe(3);
  expect(back.spare[F.MILL]).toBe(spare);
  expect(F.refundAt(back, a)).toBe(refund);
  expect(back.holders.count[F.machineRow(back, a)]).toBe(0);
  expect(back.holders.out[F.machineRow(back, a)]).toBe(F.NONE);
  must(back, { do: "redo", entry: "restored" });
  expect(back.joined.size).toBe(0);
  expect(tiles.every((t) => back.kind[t] === F.NONE)).toBe(true);
});

test("A tile names the whole building for a rotated blueprint, a copy and a move", () => {
  const y = mills(3, 2);
  const a = F.at(y, 3, 3);
  F.put(y.holders, F.holderOf(y, a), log, 2);
  must(y, join);
  must(y, { do: "saveBlueprint", slot: 0, tiles: [a] });
  const back = reopened(y);
  must(back, { do: "placeBlueprint", slot: 0, x: 11, y: 3, turns: 1 });
  must(back, { do: "copy", tiles: [a], x: 15, y: 3, turns: 2 });
  must(back, { do: "move", tiles: [a], x: 20, y: 3, turns: 3, id: "moved" });
  const here = reopened(back);
  expect(here.joined.size).toBe(18);
  for (const [x, w, h, n] of [
    [11, 2, 3, 0],
    [15, 3, 2, 0],
    [20, 2, 3, 2],
  ] as const) {
    const t = F.at(here, x, 3);
    const g = here.joined.get(t);
    expect([g?.w, g?.h]).toEqual([w, h]);
    expect(F.held(here.holders, F.machineRow(here, t), log)).toBe(n);
  }
  must(here, { do: "undo", entry: "moved" });
  expect(F.held(here.holders, F.machineRow(here, a), log)).toBe(2);
});

test("Long buildings keep their full extent when reopened and Undo separates all of them", () => {
  const y = mills(41, 1);
  must(y, join);
  const back = reopened(y);
  expect(back.joined.get(F.at(y, 42, 2))?.w).toBe(41);
  must(back, { do: "undo", entry: "join" });
  expect(back.joined.size).toBe(0);
});

test("Mixed grades add their pace, power and hold, with one clock applied to every tile", () => {
  const y = mills(2, 1);
  const a = F.at(y, 2, 2),
    b = F.at(y, 3, 2);
  must(y, { do: "build", kind: "mill", x: 3, y: 2, grade: 2, dir: 1 });
  for (const t of [a, b]) F.put(y.holders, F.holderOf(y, t), log, 4);
  const draw = F.power(y).demand;
  const rate = F.machineRate(y, a).nominal + F.machineRate(y, b).nominal;
  const balance = F.lineBalance(y);
  must(y, join);
  expect(F.power(y).demand).toBe(draw);
  expect(F.machineRate(y, b)).toMatchObject({ nominal: rate, draw: 7.5 });
  const wire = F.rewire(y);
  expect([...wire.work]).toEqual([a]);
  expect(wire.handSteps).toHaveLength(1);
  expect(F.lineBalance(y, [b])).toEqual(balance);
  expect(F.lineBalance(y)).toEqual(balance);
  expect(F.held(y.holders, F.machineRow(y, b), log)).toBe(8);
  must(y, { do: "clock", tiles: [b], n: 1, d: 2 });
  expect(F.machineRate(y, b).nominal).toBe(rate / 2);
  expect(F.lineBalance(y).made[plank]).toBe(rate / 2);
  for (let i = 0; i < 10; i++) F.step(y);
  const h = y.holders;
  const r = F.machineRow(y, a);
  expect([h.work[r], h.out[r], F.held(h, r, log)]).toEqual([1, plank, 7]);
  const back = reopened(y);
  for (let i = 0; i < 10; i++) F.step(back);
  must(back, split);
  for (const t of [a, b]) {
    const s = F.holderOf(back, t);
    expect(F.clockAt(back.holders, s)).toEqual({ n: 1, d: 2 });
    expect(back.holders.out[s]).toBe(plank);
  }
  expect([a, b].reduce((n, t) => n + F.held(back.holders, F.holderOf(back, t), log), 0)).toBe(6);
});

test("Edge belts can supply and empty the same shared hold on every side", () => {
  for (const [x, z, dir, ox, oz, out] of [
    [4, 3, 2, 3, 4, 1],
    [3, 4, 3, 1, 3, 2],
    [1, 3, 0, 3, 1, 3],
    [3, 1, 1, 4, 3, 0],
  ] as const) {
    const y = mills(2, 2);
    must(y, join);
    must(y, { do: "build", kind: "belt", x, y: z, dir });
    must(y, { do: "build", kind: "belt", x: ox, y: oz, dir: out });
    const from = F.at(y, x, z),
      to = F.at(y, ox, oz);
    y.item[from] = log;
    for (let i = 0; i < 20; i++) F.step(y);
    expect(y.item[to]).toBe(plank);
    expect(y.item[from]).toBe(F.NONE);
    expect(y.holders.count[F.machineRow(y, F.at(y, 2, 2))]).toBe(0);
    const back = reopened(y);
    must(back, split);
    for (const t of [F.at(y, 2, 2), F.at(y, 2, 3), F.at(y, 3, 2), F.at(y, 3, 3)]) {
      expect(back.holders.out[F.holderOf(back, t)]).toBe(F.NONE);
    }
  }
});

test("Whole-yard plans can join and separate machines in place while they work", () => {
  const y = mills(2, 1);
  must(y, { do: "saveYard", slot: 0 });
  must(y, join);
  must(y, { do: "saveYard", slot: 1 });
  must(y, split);
  const a = F.at(y, 2, 2);
  F.put(y.holders, F.holderOf(y, a), log, 3);
  F.step(y);
  must(y, { do: "placeBlueprint", slot: 1, x: 0, y: 0, turns: 0 });
  expect(y.joined.size).toBe(2);
  F.step(y);
  must(y, { do: "placeBlueprint", slot: 0, x: 0, y: 0, turns: 0 });
  expect(y.joined.size).toBe(0);
  expect(F.held(y.holders, F.holderOf(y, a), log)).toBe(3);
  expect(y.holders.work[F.holderOf(y, a)]).toBe(6);
});

test("A Modular Machine floor and its layout keep the building, while copies start empty", () => {
  const y = mills(0, 0);
  must(y, { do: "build", kind: "factory", x: 10, y: 6, dir: 0, price: F.shellPrice(y, F.FACTORY1) });
  const shell = F.at(y, 10, 6);
  const floor = y.factories.get(shell)?.floor;
  if (!floor) throw new Error("Missing floor");
  for (const x of [2, 3]) must(y, { do: "build", kind: "mill", x, y: 2, dir: 0, site: floor.site });
  must(y, { ...join, site: floor.site });
  must(y, { do: "saveFactory", name: "Planks", site: floor.site, version: 0, price: 0, update: [] });
  must(y, { do: "saveBlueprint", tiles: [shell], slot: 0 });
  must(y, { ...split, site: floor.site });
  F.put(floor.holders, F.holderOf(floor, F.at(floor, 3, 2)), log, 3);
  const plan = y.factoryPlans[0];
  if (!plan) throw new Error("Missing layout");
  must(y, { do: "fitFactory", factory: -(floor.site ?? 0), plan: plan.id, version: plan.version, price: 0 });
  expect(floor.joined.size).toBe(2);
  const back = reopened(y);
  const placed = back.factories.get(shell)?.floor;
  if (!placed) throw new Error("Missing saved floor");
  expect(F.held(placed.holders, F.machineRow(placed, F.at(placed, 2, 2)), log)).toBe(3);
  const pieces = F.blueprintAt(back, 0, 0, 18, 6);
  if (!pieces) throw new Error("Missing shell blueprint");
  must(back, { do: "placeBlueprint", slot: 0, x: 18, y: 6, turns: 0, price: F.priceOf(back, pieces) });
  const copy = back.factories.get(F.at(back, 18, 6))?.floor;
  if (!copy) throw new Error("Missing copied floor");
  expect(copy.joined.size).toBe(2);
  expect(copy.holders.count[F.machineRow(copy, F.at(copy, 2, 2))]).toBe(0);
});

import { expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { bareLand } from "./land.ts";
import { give, must } from "./yards.ts";

const land = bareLand(48, 18, [], [8, 8]);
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

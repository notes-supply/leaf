import { expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { bareYard, crate, fill, put, until } from "./launch.ts";
import { smelterYard, SMELTS } from "./smelteryard.ts";
import { must } from "./yards.ts";

test("a full smelter follows its copper to the belt and each held load to the slag refused at the depot", () => {
  const y = smelterYard(false);
  until(y, y.tick + 6000);
  const before = F.check(y);
  const smelter = F.at(y, ...SMELTS);
  const first = F.at(y, 10, 6);
  expect(F.stoppage(y, smelter)).toEqual({ side: "out", goods: [F.item("copper")], pieces: [first] });
  for (let i = first; i < F.at(y, 24, 6); i++) {
    const held = y.item[i] ?? F.NONE;
    if (!F.isItem(held)) throw new Error("The stopped belt should still be loaded.");
    expect(F.stoppage(y, i)).toEqual({ side: "out", goods: [held], pieces: [i + 1] });
  }
  expect(F.stoppage(y, F.at(y, 24, 6))).toEqual({
    side: "out",
    goods: [F.item("slag")],
    unsold: true,
    pieces: [F.at(y, ...y.land.depot)],
  });
  expect(F.check(y)).toEqual(before);
});

test("both edges feeding a smelter count, but a belt pointing away does not", () => {
  const y = smelterYard();
  const i = F.at(y, ...SMELTS);
  expect(F.stoppage(y, i + 1)?.pieces.toSorted((a, b) => a - b)).toEqual([F.at(y, 7, 6), F.at(y, 7, 7)]);
  must(y, { do: "turn", x: 7, y: 7, dir: 1 });
  expect(F.stoppage(y, i)).toEqual({ side: "in", goods: [F.item("salvage")], pieces: [F.at(y, 7, 6)] });
});

test("a full bench points to the missing ingredient's feed, never to the mill set to its other part", () => {
  const y = bareYard(18, 12, [10, 5]);
  const bench = put(y, "bench", [7, 5], 0);
  must(y, { do: "recipe", x: 7, y: 5, item: "tool" });
  put(y, "mill", [7, 4], 1);
  must(y, { do: "recipe", x: 7, y: 4, item: "plank" });
  const belt = put(y, "belt", [6, 5], 0);
  fill(y, bench, F.item("plank"), F.BUFFER);
  expect(F.status(y, bench)?.state).toBe("starved");
  expect(F.stoppage(y, bench)).toEqual({ side: "in", goods: [F.item("ingot")], pieces: [belt] });
  fill(y, bench, F.item("ingot"), 1);
  expect(F.stoppage(y, bench)).toBeNull();
});

test("a long Arm feeds the dropped tile, not the belt it crosses", () => {
  const y = bareYard(18, 12, [10, 5]);
  const mill = put(y, "mill", [7, 5], 0);
  must(y, { do: "recipe", x: 7, y: 5, item: "plank" });
  const arm = put(y, "leapfrog", [5, 5], 0);
  put(y, "belt", [6, 5], 1);
  expect(F.stoppage(y, mill)?.pieces).toEqual([arm]);
  must(y, { do: "hop", x: 5, y: 5, item: "ore" });
  expect(F.stoppage(y, mill)?.pieces).toEqual([]);
});

test("a Charger can be fed by an Arm set to a partly charged cell, but not a full one", () => {
  const y = bareYard(18, 12, [10, 5]);
  const i = put(y, "charger", [6, 5], 0);
  const arm = put(y, "leapfrog", [4, 5], 0);
  must(y, { do: "hop", x: 4, y: 5, item: "charged2" });
  expect(F.stoppage(y, i)?.pieces).toEqual([arm]);
  must(y, { do: "hop", x: 4, y: 5, item: "charged3" });
  expect(F.stoppage(y, i)?.pieces).toEqual([]);
});

test("a backed-up Charger follows the belt and its cell as the cell loses a bar", () => {
  const y = bareYard(18, 12, [10, 5]);
  const i = put(y, "charger", [6, 5], 0);
  const belt = put(y, "belt", [8, 5], 0);
  fill(y, i, F.CHARGED.plain, 3);
  until(y, 100);
  const before = F.check(y);
  expect(F.stoppage(y, i)).toEqual({ side: "out", goods: [F.CHARGED.gives], pieces: [belt] });
  expect(F.check(y)).toEqual(before);
  until(y, F.CHARGED.beat + 1);
  expect(F.stoppage(y, i)).toEqual({ side: "out", goods: [F.item("charged2")], pieces: [belt] });
});

test("the sorter points down the chosen branch on both sides of the handoff", () => {
  const y = bareYard(18, 12, [10, 5]);
  const sorter = put(y, "sorter", [6, 5], 0);
  const mill = put(y, "mill", [7, 5], 0);
  const bin = crate(y, [6, 4], 3, F.item("deadfall"), y.open.crate, true);
  must(y, { do: "recipe", x: 7, y: 5, item: "plank" });
  expect(F.stoppage(y, mill)?.pieces).toEqual([sorter]);
  must(y, { do: "sort", x: 6, y: 5, item: "deadfall" });
  y.item[sorter] = F.item("deadfall");
  y.prog[sorter] = F.ACROSS;
  expect(F.stoppage(y, mill)?.pieces).toEqual([]);
  expect(F.stoppage(y, sorter)?.pieces).toEqual([bin]);
});

test("a by-product names the receiver of that outlet, even with steel at the other one", () => {
  const y = bareYard(18, 12, [10, 5], 10);
  const furnace = put(y, "furnace", [6, 5], 0);
  put(y, "belt", [8, 5], 0);
  const bin = crate(y, [8, 6], 0, F.item("slag"), y.open.crate, true);
  const r = F.holderOf(y, furnace);
  y.holders.out[r] = F.item("steel");
  y.holders.also[r] = F.item("slag");
  expect(F.stoppage(y, furnace)).toEqual({ side: "out", goods: [F.item("slag")], pieces: [bin] });
});

test("an open crate follows its unsent gear to the first belt or full crate, a shut one keeps it", () => {
  for (const end of ["backed up", "full", "wrong way", "taking", "empty tile"]) {
    const y = bareYard(18, 16, [13, 12]);
    const gear = F.item("gear");
    const i = crate(y, [4, 3], 0, gear, 2);
    if (end === "wrong way" || end === "backed up") put(y, "belt", [5, 3], end === "wrong way" ? 2 : 0);
    if (end === "full" || end === "taking") crate(y, [5, 3], 0, gear, end === "full" ? y.open.crate : 0, true);
    until(y, 30);
    const before = F.check(y);
    const why = F.stoppage(y, i);
    if (end === "taking") expect(why).toBeNull();
    else {
      expect(why).toEqual({ side: "out", goods: [gear], pieces: end === "empty tile" ? [] : [i + 1] });
      if (end === "backed up") expect(F.status(y, i)?.waitingOut).toBe(gear);
      else expect(F.status(y, i)?.stuck).toBe(gear);
    }
    expect(F.check(y)).toEqual(before);
    must(y, { do: "crate", x: 4, y: 3, open: false });
    expect(F.stoppage(y, i)).toBeNull();
  }
});

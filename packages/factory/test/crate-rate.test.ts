import { expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { designYard, put } from "./designed.ts";
import { crate, run } from "./launch.ts";
import { flatOut } from "./yards.ts";

/** Keep the source stocked and count what reaches the depot over a minute on the same nine tiles. */
function delivered(grade: number, ...buffers: (number | null)[]): number {
  const y = designYard();
  put(y, "crate", 31, 15, 0);
  run(y, [32, 15], 0, 4, grade);
  for (const [j, size] of buffers.entries()) {
    put(y, "crate", 36 + j, 15, 0);
    F.setCrateHolds(y, 36 + j, 15, size);
  }
  run(y, [36 + buffers.length, 15], 0, 5 - buffers.length, grade);
  return flatOut(y, 31, 15);
}

for (let grade = 1; grade <= F.TOP; grade++) {
  test(`one buffer or two touching buffers keep up with a grade ${grade} belt`, () => {
    const belt = delivered(grade);
    expect(belt).toBe(F.carried(grade));
    for (const size of [null, ...F.CRATE_SIZES]) {
      expect(delivered(grade, size)).toBe(belt);
      expect(delivered(grade, size, size)).toBe(belt);
    }
  });
}

/** Replace the final belt facing the entrance or exit with a buffer. */
function across(grade: number, buffer: "entrance" | "exit" | null, half = false): number {
  const y = designYard();
  put(y, "factory", 38, 15, 0);
  const f = F.roomAtTile(y, F.at(y, 38, 15));
  if (!f) throw new Error("Missing floor");
  if (half) F.setClocks(y, [f.tile], { n: 1, d: 2 });
  put(y, "crate", 33, 15, 0);
  run(y, [34, 15], 0, 3, grade);
  if (buffer === "entrance") put(y, "crate", 37, 15, 0);
  else put(y, "belt", 37, 15, 0, grade);
  const last = f.floor.land.w - 2;
  for (let x = 1; x < last; x++) put(f.floor, "belt", x, 7, 0, grade);
  if (buffer === "exit") {
    put(f.floor, "crate", last, 7, 0);
    F.setCrateHolds(f.floor, last, 7, 16);
  } else put(f.floor, "belt", last, 7, 0, grade);
  run(y, [39, 15], 0, 2, grade);
  return flatOut(y, 33, 15);
}

test("a crate facing either side of a Factory wall keeps up with the line", () => {
  for (let grade = 1; grade <= F.TOP; grade++) {
    const belt = across(grade, null);
    expect(belt).toBe(F.carried(grade));
    expect([across(grade, "entrance"), across(grade, "exit")]).toEqual([belt, belt]);
  }
  const half = across(F.TOP, null, true);
  expect(half).toBe(F.carried(F.TOP) / 2);
  expect([across(F.TOP, "entrance", true), across(F.TOP, "exit", true)]).toEqual([half, half]);
});

test("a batch stops at the crate's size and the remaining items survive a reload", () => {
  const y = designYard();
  const plank = F.item("plank");
  const ore = F.item("ore");
  crate(y, [36, 15], 0, ore, 8);
  const receiver = crate(y, [37, 15], 0, plank, 14, true);
  F.setCrateHolds(y, 37, 15, 16);
  run(y, [38, 15], 0, 3, F.TOP);
  F.step(y);
  expect(y.holders.count[F.holderOf(y, receiver)]).toBe(16);
  const back = F.decode(F.encode(y), y.land);
  if (!back) throw new Error("Missing yard");
  F.setOpen(back, 37, 15, true);
  for (let t = 0; t < 16; t++) F.step(back);
  expect([back.depot[plank], back.depot[ore]]).toEqual([14, 8]);
});

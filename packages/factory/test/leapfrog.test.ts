import { expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { designYard, keep, put, tell } from "./designed.ts";
import { near, tileNear } from "./near.ts";
import { must } from "./yards.ts";

const row = (y: F.Yard, x: number, z: number) => F.holderOf(y, F.at(y, x, z));

test.each([1, 5, 9])("a Leapfrog takes from a passing grade %i line and leaves the rest on it", (grade) => {
  const y = designYard();
  y.open = { ...y.open, depot: 1000, crate: 1000 };
  put(y, "pylon", 37, 15, 0);
  put(y, "crate", 34, 14, 0);
  for (let x = 35; x <= 39; x++) put(y, "belt", x, 14, 0, grade);
  put(y, "crate", 40, 14, 3);
  put(y, "leapfrog", 38, 15, 1);
  put(y, "belt", 38, 16, 0);
  put(y, "crate", 38, 17, 1);
  const h = y.holders;
  const source = row(y, 34, 14);
  for (let i = 0; i < 100; i++) F.put(h, source, F.DEADFALL);
  for (let n = 0; n < 500; n++) F.step(y);
  const count = (r: number) => (h.count[r] ?? 0) + (h.out[r] === F.NONE ? 0 : 1);
  const hopped = count(row(y, 38, 17));
  expect(hopped).toBeGreaterThan(0);
  expect(hopped).toBeLessThan(100);
  expect(hopped + count(row(y, 40, 14))).toBe(100);
  expect(y.item[F.at(y, 38, 16)]).toBe(F.NONE);
});

test("a passing belt keeps what the mill won't take, then feeds it when stalled", () => {
  const y = designYard();
  put(y, "belt", 38, 14, 0);
  put(y, "leapfrog", 38, 15, 1);
  put(y, "mill", 38, 17, 1);
  tell(y, 38, 17, "plank");
  const i = F.at(y, 38, 14);
  y.item[i] = F.item("ingot");
  for (let n = 0; n < 15; n++) F.step(y);
  expect(y.item[i]).toBe(F.item("ingot"));
  y.item[i] = F.DEADFALL;
  for (let n = 0; n < 24; n++) F.step(y);
  expect(y.holders.out[row(y, 38, 17)]).toBe(F.item("plank"));
});

test("an aimed crate feeds a spring. A save in flight and a blocked landing lose nothing", () => {
  const y = F.create({ tier: 7, seed: 3 });
  const { x, y: z } = near(-3, -3);
  put(y, "crate", x, z, 0);
  put(y, "leapfrog", x + 1, z, 0);
  const n = F.item("brick");
  F.put(y.holders, row(y, x, z), n);
  for (let t = 0; t < 4; t++) F.step(y);
  expect(y.holders.also[row(y, x + 1, z)]).toBe(n);
  const read = F.decode(F.encode(y));
  if (!read) throw Error("lost yard");
  for (let t = 0; t < 25; t++) {
    F.step(y);
    F.step(read);
    expect(F.check(read)).toBe(F.check(y));
  }
  expect(read.holders.out[row(read, x + 1, z)]).toBe(n);
  put(read, "belt", x + 3, z, 0);
  F.step(read);
  expect(read.item[tileNear(0, -3)]).toBe(n);
  expect(read.holders.out[row(read, x + 1, z)]).toBe(F.NONE);
});

test("a Factory measures the pickup, the hop and the mill together", () => {
  const y = designYard();
  put(y, "belt", 11, 9, 1);
  put(y, "belt", 11, 10, 1);
  put(y, "leapfrog", 12, 10, 0);
  put(y, "mill", 14, 10, 0);
  tell(y, 14, 10, "plank");
  put(y, "belt", 15, 10, 0);
  const block = [11, 12, 14].map((x) => F.at(y, x, 10));
  expect(F.saveDesign(y, block.slice(0, 2))).not.toBeNull();
  expect(keep(y, block)).toBeNull();
  const d = y.designs[0];
  if (!d) throw Error("No design");
  expect(F.designReading(d)).toMatchObject({
    ins: [{ item: F.DEADFALL, a: 50 }],
    outs: [{ item: F.item("plank"), a: 50 }],
    draw: 4,
  });
});

test("a clocked spring turns with its blueprint and comes back with Undo", () => {
  const y = designYard();
  const at = F.at(y, 38, 15);
  const clock = { n: 1, d: 2 };
  must(y, { do: "build", kind: "leapfrog", x: 38, y: 15, dir: 1, grade: 2, clock });
  expect(F.saveBlueprint(y, 0, [at])).toBeNull();
  must(y, { id: "r1", do: "remove", x: 38, y: 15 });
  const text = F.encode(y);
  expect(JSON.parse(text).v).toBe(F.HOPPING);
  const back = F.decode(text, y.land);
  if (!back) throw Error("No saved blueprint");
  must(back, { id: "u1", do: "undo", entry: "r1" });
  expect(F.clockAt(back.holders, row(back, 38, 15))).toEqual(clock);
  expect(F.blueprintAt(back, 0, 1, 39, 14)).toMatchObject([{ kind: F.LEAPFROG, dir: 2, grade: 2, clock }]);
});

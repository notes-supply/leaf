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

const spring = { x: 38, y: 15 };
const plank = F.item("plank");

function backFromSave(y: F.Yard): F.Yard {
  const text = F.encode(y);
  const back = F.decode(text, y.land);
  if (!back) throw Error("Spring save would not read");
  expect(F.check(back)).toBe(F.check(y));
  return back;
}

test.each(F.HOP_REACHES)("reach %i earns its distance in whole half-ticks at every grade", (reach) => {
  for (const grade of [1, 2, 3]) {
    const y = designYard();
    put(y, "belt", 38, 14, 0);
    put(y, "leapfrog", 38, 15, 1, grade);
    must(y, { do: "hop", ...spring, reach });
    const target = 16 + reach;
    put(y, "belt", 38, target, 0);
    const i = F.at(y, 38, 15);
    const r = F.holderOf(y, i);
    const landing = F.at(y, 38, target);
    const work = 8 * (reach + 1);
    const speed = grade + 1;
    expect(F.machineRate(y, i).nominal).toBe((600 * speed) / work);
    y.item[F.at(y, 38, 14)] = plank;
    const ticks = Math.ceil(work / speed);
    F.stepTo(y, ticks - 1);
    expect(y.holders.also[r]).toBe(plank);
    expect(y.item[landing]).toBe(F.NONE);
    const back = backFromSave(y);
    F.step(y);
    F.step(back);
    expect(F.check(back)).toBe(F.check(y));
    expect(y.item[landing]).toBe(plank);
    expect(y.holders.work[r]).toBe(ticks * speed - work);
  }
});

test.each([1, 5, 9])("an Arm set to planks leaves arriving deadfall on a passing grade %i belt", (grade) => {
  const y = designYard();
  put(y, "pylon", 37, 15, 0);
  put(y, "crate", 34, 14, 0);
  for (let x = 35; x <= 39; x++) put(y, "belt", x, 14, 0, grade);
  put(y, "crate", 40, 14, 3);
  F.setOpen(y, 40, 14, false);
  must(y, { do: "build", kind: "leapfrog", ...spring, dir: 1, item: "plank" });
  put(y, "crate", 38, 17, 1);
  F.setOpen(y, 38, 17, false);

  const feed = row(y, 34, 14);
  const end = row(y, 40, 14);
  const drop = row(y, 38, 17);
  for (let n = 0; n < 80; n++) F.put(y.holders, feed, F.DEADFALL);
  F.stepTo(y, 1200);
  expect(F.held(y.holders, drop, F.DEADFALL)).toBe(0);
  expect(F.held(y.holders, end, F.DEADFALL)).toBe(80);

  F.put(y.holders, feed, plank);
  F.stepTo(y, 1300);
  expect(F.held(y.holders, drop, plank)).toBe(1);
});

test("a choice filters a passing belt and a direct feed without taking a rejected item", () => {
  for (const dir of [0, 1]) {
    const y = designYard();
    put(y, "belt", 38, 14, dir);
    must(y, { do: "build", kind: "leapfrog", ...spring, dir: 1, reach: 3, item: "plank" });
    put(y, "crate", 38, 19, 1);
    const from = F.at(y, 38, 14);
    y.item[from] = F.DEADFALL;
    F.stepTo(y, 22);
    expect(y.item[from]).toBe(F.DEADFALL);
    must(y, { do: "hop", ...spring, item: null });
    F.stepTo(y, 45);
    expect(y.item[from]).toBe(F.NONE);
    expect(y.holders.out[row(y, 38, 19)]).toBe(F.DEADFALL);
  }
});

test("a passing pickup needs both a match and a willing landing across all three belts", () => {
  const y = designYard();
  put(y, "belt", 38, 14, 0);
  put(y, "leapfrog", 38, 15, 1);
  for (let z = 16; z < 19; z++) put(y, "belt", 38, z, 0);
  put(y, "mill", 38, 19, 1);
  tell(y, 38, 19, "plank");
  must(y, { do: "hop", ...spring, reach: 3, item: "ingot" });
  const from = F.at(y, 38, 14);
  y.item[from] = F.item("ingot");
  F.stepTo(y, 25);
  expect(y.item[from]).toBe(F.item("ingot"));
  y.item[from] = F.DEADFALL;
  F.stepTo(y, 50);
  expect(y.item[from]).toBe(F.DEADFALL);
  must(y, { do: "hop", ...spring, item: F.itemName(F.DEADFALL) });
  F.stepTo(y, 95);
  expect(y.holders.out[row(y, 38, 19)]).toBe(plank);
});

test("extending a blocked hop earns the extra distance. A new filter and Undo keep the cargo", () => {
  const y = designYard();
  put(y, "leapfrog", 38, 15, 1);
  const r = row(y, 38, 15);
  y.holders.also[r] = plank;
  F.stepTo(y, 10);
  expect(y.holders.out[r]).toBe(plank);
  must(y, { do: "hop", id: "far", ...spring, reach: 3, item: "ingot" });
  put(y, "belt", 38, 19, 0);
  F.stepTo(y, 17);
  expect(y.holders.also[r]).toBe(plank);
  expect(y.holders.work[r]).toBe(30);
  const back = backFromSave(y);
  F.step(y);
  expect(y.item[F.at(y, 38, 19)]).toBe(plank);
  must(back, { do: "undo", entry: "far" });
  const i = F.at(back, 38, 15);
  expect([F.hopReach(back, i), back.set[i]]).toEqual([1, F.NONE]);
  put(back, "belt", 38, 17, 0);
  F.step(back);
  expect(back.item[F.at(back, 38, 17)]).toBe(plank);
  expect(back.item[F.at(back, 38, 19)]).toBe(F.NONE);
});

test("a chosen spring survives a rotated blueprint, a plan and a save where only Undo knows it", () => {
  const y = designYard();
  const i = F.at(y, 38, 15);
  must(y, {
    do: "build",
    kind: "leapfrog",
    ...spring,
    dir: 1,
    grade: 2,
    reach: 3,
    item: "plank",
    clock: { n: 1, d: 2 },
  });
  const settings = (w: F.Yard, x: number, z: number) => {
    const t = F.at(w, x, z);
    return [F.hopReach(w, t), w.set[t], w.grade[t], F.clockAt(w.holders, F.holderOf(w, t))];
  };
  const expected = [3, plank, 2, { n: 1, d: 2 }];
  const onlyUndo = backFromSave(y);
  must(onlyUndo, { do: "remove", ...spring, id: "gone" });
  const back = backFromSave(onlyUndo);
  expect(JSON.parse(F.encode(back)).v).toBe(F.HOP_CHOICES);
  must(back, { do: "undo", entry: "gone" });
  expect(settings(back, 38, 15)).toEqual(expected);
  expect(F.saveBlueprint(y, 0, [i])).toBeNull();
  expect(F.saveYard(y, 1)).toBeNull();
  must(y, { do: "remove", ...spring });
  y.history = [];
  const plan = backFromSave(y);
  expect(JSON.parse(F.encode(plan)).v).toBe(F.HOP_CHOICES);
  must(plan, { do: "placeBlueprint", x: 39, y: 14, turns: 1, slot: 0 });
  expect(settings(plan, 39, 14)).toEqual(expected);
  expect(F.nextOf(plan, F.at(plan, 39, 14))).toBe(F.at(plan, 35, 14));
  must(plan, { do: "placeBlueprint", x: 0, y: 0, turns: 0, slot: 1 });
  expect(settings(plan, 38, 15)).toEqual(expected);
});

test("a reach cannot wrap at an edge, skip fractions of a tile or choose an unknown thing", () => {
  const y = designYard();
  put(y, "leapfrog", 46, 15, 0);
  must(y, { do: "hop", x: 46, y: 15, reach: 3 });
  expect(F.nextOf(y, F.at(y, 46, 15))).toBe(-1);
  for (const fields of [{ reach: 0 }, { reach: 1.5 }, { reach: 4 }, { item: "missing" }]) {
    for (const what of [{ do: "hop" }, { do: "build", kind: "leapfrog", dir: 0 }]) {
      expect(F.readCommand({ ...what, tick: 0, ...spring, ...fields })).toBeNull();
    }
  }
});

test.each([1, 5, 9])("a long hop merges into the middle of a grade %i line without losing either feed", (grade) => {
  const y = designYard();
  y.open = { ...y.open, crate: 1000, depot: 1000 };
  put(y, "crate", 38, 14, 1);
  put(y, "leapfrog", 38, 15, 1);
  must(y, { do: "hop", ...spring, reach: 3, item: "plank" });
  put(y, "crate", 34, 19, 0);
  for (let x = 35; x <= 40; x++) put(y, "belt", x, 19, 0, grade);
  put(y, "crate", 41, 19, 0);
  F.setOpen(y, 41, 19, false);
  for (let k = 0; k < 40; k++) {
    F.put(y.holders, row(y, 38, 14), plank);
    F.put(y.holders, row(y, 34, 19), F.item("ingot"));
  }
  F.stepTo(y, 1200);
  const sink = row(y, 41, 19);
  expect(F.held(y.holders, sink, plank)).toBe(40);
  expect(F.held(y.holders, sink, F.item("ingot"))).toBe(40);
});

test("a measured block follows a long hop only for the item it will take", () => {
  const y = designYard();
  put(y, "belt", 11, 9, 1);
  put(y, "belt", 11, 10, 1);
  put(y, "leapfrog", 12, 10, 0);
  put(y, "mill", 16, 10, 0);
  tell(y, 16, 10, "plank");
  put(y, "belt", 17, 10, 0);
  const block = [11, 12, 16].map((x) => F.at(y, x, 10));
  must(y, { do: "hop", x: 12, y: 10, reach: 3, item: "ingot" });
  expect(keep(y, block)).not.toBeNull();
  must(y, { do: "hop", x: 12, y: 10, item: F.itemName(F.DEADFALL) });
  expect(keep(y, block)).toBeNull();
  const d = y.designs.at(-1);
  if (!d) throw Error("No design");
  expect(F.designReading(d)).toMatchObject({
    ins: [{ item: F.DEADFALL, a: 37.5 }],
    outs: [{ item: plank, a: 37.5 }],
  });
});

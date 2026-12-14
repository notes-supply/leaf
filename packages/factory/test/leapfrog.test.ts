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

test.each([1, 2, 3, 4])("pickup %i and every drop land at the stated rate across a save", (pickup) => {
  for (const drop of [1, 2, 3, 4])
    for (const grade of [1, 2, 3]) {
      const y = designYard();
      const from = 15 - pickup;
      put(y, "belt", 38, from, 0);
      must(y, { do: "build", kind: "leapfrog", ...spring, dir: 1, pickup, reach: drop - 1, grade });
      const target = 15 + drop;
      put(y, "belt", 38, target, 0);
      const i = F.at(y, 38, 15);
      const r = F.holderOf(y, i);
      const landing = F.at(y, 38, target);
      const work = 8 * Math.max(2, drop - 1 + pickup);
      const speed = grade + 1;
      expect(F.machineRate(y, i).nominal).toBe((600 * speed) / work);
      expect(F.pickupOf(y, i)).toBe(F.at(y, 38, from));
      expect(F.nextOf(y, i)).toBe(landing);
      y.item[F.at(y, 38, from)] = plank;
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

test("moving a blocked grade II drop from 1 to 2 keeps its two spare half-ticks", () => {
  const y = designYard();
  must(y, { do: "build", kind: "leapfrog", ...spring, dir: 1, grade: 2, reach: 0 });
  const r = row(y, 38, 15);
  y.holders.also[r] = plank;
  F.stepTo(y, 6);
  expect([y.holders.out[r], y.holders.work[r]]).toEqual([plank, 2]);
  must(y, { do: "hop", ...spring, reach: 1 });
  expect([y.holders.out[r], y.holders.work[r]]).toEqual([plank, 2]);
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
  for (const fields of [
    { reach: -1 },
    { reach: 1.5 },
    { reach: 4 },
    { pickup: 0 },
    { pickup: 1.5 },
    { pickup: 5 },
    { pickup: null },
    { item: "missing" },
  ]) {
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

test("changing pickup or undoing it in flight applies only to the next load, even after a save", () => {
  const y = designYard();
  put(y, "belt", 38, 12, 0);
  put(y, "belt", 38, 14, 0);
  put(y, "belt", 38, 17, 0);
  must(y, { do: "build", kind: "leapfrog", ...spring, dir: 1, pickup: 3 });
  const i = F.at(y, 38, 15);
  y.item[F.at(y, 38, 12)] = plank;
  y.item[F.at(y, 38, 14)] = F.DEADFALL;
  F.stepTo(y, 3);
  must(y, { do: "hop", ...spring, pickup: 1, id: "closer" });
  expect(F.flightPickup(y, i)).toBe(3);
  const back = backFromSave(y);
  must(y, { do: "undo", entry: "closer" });
  expect(F.hopPickup(y, i)).toBe(3);
  for (const w of [y, back]) {
    F.stepTo(w, 15);
    expect(w.item[F.at(w, 38, 17)]).toBe(F.NONE);
    F.step(w);
    expect(w.item[F.at(w, 38, 17)]).toBe(plank);
    w.item[F.at(w, 38, 17)] = F.NONE;
    F.stepTo(w, 24);
  }
  expect(back.item[F.at(back, 38, 17)]).toBe(F.DEADFALL);
  expect(y.item[F.at(y, 38, 17)]).toBe(F.NONE);
  expect(y.item[F.at(y, 38, 14)]).toBe(F.DEADFALL);
  must(back, { do: "undo", entry: "closer" });
  expect(F.hopPickup(back, i)).toBe(3);
});

test("an adjacent drop feeds the next Arm even when a longer pickup points at the first one", () => {
  const y = designYard();
  put(y, "crate", 38, 14, 1);
  for (const z of [15, 16, 19])
    must(y, { do: "build", kind: "leapfrog", x: 38, y: z, dir: 1, pickup: z === 19 ? 4 : 1, reach: 0 });
  for (const z of [17, 20]) {
    put(y, "crate", 38, z, 0);
    F.setOpen(y, 38, z, false);
  }
  for (let n = 0; n < 20; n++) F.put(y.holders, row(y, 38, 14), plank);
  F.stepTo(y, 220);
  expect(F.held(y.holders, row(y, 38, 17), plank)).toBe(20);
  expect(F.held(y.holders, row(y, 38, 20), plank)).toBe(0);
  expect(F.beltLine(y, F.at(y, 38, 15))).toEqual([F.at(y, 38, 15), F.at(y, 38, 16)]);
});

test("a four-tile load remembers where it started through each shorter setting and a save", () => {
  let y = designYard();
  put(y, "belt", 38, 11, 0);
  put(y, "belt", 38, 16, 0);
  must(y, { do: "build", kind: "leapfrog", ...spring, dir: 1, pickup: 4, reach: 0 });
  const i = F.at(y, 38, 15);
  y.item[F.at(y, 38, 11)] = plank;
  F.stepTo(y, 3);
  for (const pickup of [3, 2, 1, 4, 1] as const) {
    must(y, { do: "hop", ...spring, pickup });
    y = backFromSave(y);
    expect(F.hopPickup(y, i)).toBe(pickup);
    expect(F.flightPickup(y, i)).toBe(4);
  }
  F.stepTo(y, 15);
  expect(y.item[F.at(y, 38, 16)]).toBe(F.NONE);
  F.step(y);
  expect(y.item[F.at(y, 38, 16)]).toBe(plank);
  expect(F.flightPickup(y, i)).toBe(1);
});

test("after both distances change, a load from 4 still needs the new reader on its own", () => {
  const y = designYard();
  put(y, "belt", 38, 11, 0);
  put(y, "belt", 38, 17, 0);
  put(y, "belt", 38, 19, 0);
  must(y, { do: "build", kind: "leapfrog", ...spring, dir: 1, pickup: 4, reach: 3 });
  y.item[F.at(y, 38, 11)] = plank;
  F.stepTo(y, 3);
  must(y, { do: "hop", ...spring, pickup: 1, reach: 1 });
  y.history = [];
  const back = backFromSave(y);
  expect(JSON.parse(F.encode(back)).v).toBe(F.ARM_ENDS);
  F.stepTo(back, 19);
  expect(back.item[F.at(back, 38, 17)]).toBe(F.NONE);
  F.step(back);
  expect(back.item[F.at(back, 38, 17)]).toBe(plank);
  expect(JSON.parse(F.encode(back)).v).toBe(F.HOPPING);
});

test.each([
  [4, 1],
  [1, 0],
  [4, 0],
] as const)("pickup %i and skip %i survive Undo, Redo and a turned plan", (pickup, reach) => {
  const y = designYard();
  const i = F.at(y, 38, 15);
  put(y, "leapfrog", 38, 15, 1);
  must(y, { id: "ends", do: "hop", ...spring, pickup, reach });
  must(y, { id: "old", do: "undo", entry: "ends" });
  expect(JSON.parse(F.encode(y)).v).toBe(F.ARM_ENDS);
  const back = backFromSave(y);
  must(back, { do: "redo", entry: "old" });
  expect([F.hopPickup(back, i), F.hopReach(back, i)]).toEqual([pickup, reach]);
  must(back, { id: "gone", do: "remove", ...spring });
  expect(JSON.parse(F.encode(back)).v).toBe(F.ARM_ENDS);
  const restored = backFromSave(back);
  must(restored, { do: "undo", entry: "gone" });
  expect(F.saveBlueprint(restored, 0, [i])).toBeNull();
  expect(F.saveYard(restored, 1)).toBeNull();
  must(restored, { do: "remove", ...spring });
  restored.history = [];
  const plan = backFromSave(restored);
  expect(JSON.parse(F.encode(plan)).v).toBe(F.ARM_ENDS);
  must(plan, { do: "placeBlueprint", x: 39, y: 14, turns: 1, slot: 0 });
  const a = F.at(plan, 39, 14);
  expect(F.pickupOf(plan, a)).toBe(F.at(plan, 39 + pickup, 14));
  expect(F.nextOf(plan, a)).toBe(F.at(plan, 38 - reach, 14));
  must(plan, { do: "placeBlueprint", x: 0, y: 0, turns: 0, slot: 1 });
  expect([F.hopPickup(plan, i), F.hopReach(plan, i)]).toEqual([pickup, reach]);
});

test("a longer pickup kept only by Redo survives a save and restores the rate", () => {
  const y = designYard();
  put(y, "leapfrog", 38, 15, 1);
  const i = F.at(y, 38, 15);
  must(y, { do: "hop", ...spring, pickup: 3, reach: 3, item: "plank", id: "across" });
  must(y, { do: "undo", entry: "across", id: "near" });
  expect(F.hopPickup(y, i)).toBe(1);
  expect(JSON.parse(F.encode(y)).v).toBe(F.ARM_PICKUP);
  const back = backFromSave(y);
  must(back, { do: "redo", entry: "near", id: "far" });
  expect([F.hopPickup(back, i), F.hopReach(back, i), back.set[i], F.machineRate(back, i).nominal]).toEqual([
    3,
    3,
    plank,
    25,
  ]);
  must(back, { do: "undo", entry: "far", id: "again" });
  expect(F.hopPickup(back, i)).toBe(1);
});

test("the pickup is kept with the drop through rotation, a plan and an Undo-only save", () => {
  const y = designYard();
  const i = F.at(y, 38, 15);
  must(y, { do: "build", kind: "leapfrog", ...spring, dir: 1, pickup: 3, reach: 2, item: "plank" });
  const removed = backFromSave(y);
  must(removed, { do: "remove", ...spring, id: "gone" });
  const back = backFromSave(removed);
  expect(JSON.parse(F.encode(back)).v).toBe(F.ARM_PICKUP);
  must(back, { do: "undo", entry: "gone" });
  expect(F.pickupOf(back, i)).toBe(F.at(y, 38, 12));
  expect(F.saveBlueprint(y, 0, [i])).toBeNull();
  expect(F.saveYard(y, 1)).toBeNull();
  must(y, { do: "remove", ...spring });
  y.history = [];
  const plan = backFromSave(y);
  expect(JSON.parse(F.encode(plan)).v).toBe(F.ARM_PICKUP);
  must(plan, { do: "placeBlueprint", x: 39, y: 14, turns: 1, slot: 0 });
  const a = F.at(plan, 39, 14);
  expect([F.pickupOf(plan, a), F.nextOf(plan, a), plan.set[a]]).toEqual([
    F.at(plan, 42, 14),
    F.at(plan, 36, 14),
    plank,
  ]);
  must(plan, { do: "placeBlueprint", x: 0, y: 0, turns: 0, slot: 1 });
  expect([F.hopPickup(plan, i), F.hopReach(plan, i), plan.set[i]]).toEqual([3, 2, plank]);
});

test.each([
  [1, 1],
  [3, 4],
  [4, 1],
  [4, 4],
] as const)("an Arm set to %i and %i filters a passing belt", (pickup, drop) => {
  const from = 15 - pickup;
  const to = 15 + drop;
  for (const grade of [1, 5, 9]) {
    const y = designYard();
    y.open = { ...y.open, depot: 1000, crate: 1000 };
    put(y, "pylon", 37, 15, 0);
    put(y, "crate", 34, from, 0);
    for (let x = 35; x <= 39; x++) put(y, "belt", x, from, 0, grade);
    put(y, "crate", 40, from, 3);
    F.setOpen(y, 40, from, false);
    must(y, { do: "build", kind: "leapfrog", ...spring, dir: 1, pickup, reach: drop - 1, item: "plank" });
    for (let z = from + 1; z < to; z++) if (z !== 15) put(y, "belt", 38, z, 0);
    put(y, "crate", 38, to, 1);
    F.setOpen(y, 38, to, false);
    const source = row(y, 34, from),
      end = row(y, 40, from),
      sink = row(y, 38, to);
    for (const n of [F.DEADFALL, plank]) for (let k = 0; k < 80; k++) F.put(y.holders, source, n);
    F.stepTo(y, 1200);
    const sent = F.held(y.holders, sink, plank);
    expect(sent).toBeGreaterThan(0);
    expect(sent + F.held(y.holders, end, plank)).toBe(80);
    expect(F.held(y.holders, end, F.DEADFALL)).toBe(80);
    expect(F.held(y.holders, sink, F.DEADFALL)).toBe(0);
  }
});

test.each(["belt", "joiner", "sorter", "splitter", "tunnel"] as const)(
  "a distant %s feeds the Arm across a working belt without mixing the lines",
  (kind) => {
    for (const grade of [1, 9]) {
      const y = designYard();
      y.open = { ...y.open, depot: 1000, crate: 1000 };
      put(y, "pylon", 37, 14, 0);
      const feed = kind === "tunnel" ? 9 : 11;
      put(y, "crate", 38, feed, 1);
      if (kind === "tunnel") must(y, { do: "stand", pieces: [{ kind, x: 38, y: 10, dir: 1, span: 1, grade }] });
      else put(y, kind, 38, 12, 1, grade);
      put(y, "crate", 36, 13, 0);
      for (let x = 37; x <= 39; x++) put(y, "belt", x, 13, 0, grade);
      put(y, "crate", 40, 13, 0);
      F.setOpen(y, 40, 13, false);
      put(y, "crate", 38, 14, 1);
      must(y, { do: "build", kind: "leapfrog", ...spring, dir: 1, pickup: 3, reach: 3 });
      put(y, "crate", 38, 19, 1);
      F.setOpen(y, 38, 19, false);
      for (let k = 0; k < 12; k++) {
        F.put(y.holders, row(y, 38, feed), plank);
        F.put(y.holders, row(y, 36, 13), F.DEADFALL);
      }
      F.put(y.holders, row(y, 38, 14), F.item("ingot"));
      F.stepTo(y, 500);
      expect(F.held(y.holders, row(y, 38, 19), plank)).toBe(12);
      expect(F.held(y.holders, row(y, 40, 13), F.DEADFALL)).toBe(12);
      expect(F.held(y.holders, row(y, 40, 13), plank)).toBe(0);
      expect(y.holders.out[row(y, 38, 14)]).toBe(F.item("ingot"));
    }
  },
);

test.each([3, 4])("an outlet %i tiles away can refill the Arm on the tick it lands, in either direction", (pickup) => {
  for (const dir of [1, 3]) {
    const sign = dir === 1 ? 1 : -1;
    for (const inlet of ["crate", "belt", "joiner"] as const) {
      const y = designYard();
      const from = 15 - pickup * sign;
      const feed = from - (inlet === "crate" ? 0 : 2 * sign);
      const to = 15 + 4 * sign;
      put(y, "crate", 38, feed, dir);
      if (inlet !== "crate") {
        put(y, "belt", 38, from - sign, dir);
        put(y, inlet, 38, from, dir);
      }
      must(y, { do: "build", kind: "leapfrog", ...spring, dir, pickup, reach: 3 });
      put(y, "crate", 38, to, dir);
      F.setOpen(y, 38, to, false);
      for (let n = 0; n < 40; n++) F.put(y.holders, row(y, 38, feed), plank);
      const count = () => F.held(y.holders, row(y, 38, to), plank);
      F.stepTo(y, 60);
      const before = count();
      F.stepTo(y, 60 + 840); // 35 loads at 24 ticks or 30 at 28 ticks.
      expect([dir, inlet, count() - before]).toEqual([dir, inlet, pickup === 3 ? 35 : 30]);
    }
  }
});

test("a distant shut crate and a wrong item wait at their own outlet until allowed", () => {
  const y = designYard();
  put(y, "crate", 38, 13, 1);
  F.setOpen(y, 38, 13, false);
  put(y, "belt", 38, 14, 0);
  must(y, { do: "build", kind: "leapfrog", ...spring, dir: 1, pickup: 2, item: "plank" });
  put(y, "crate", 38, 17, 1);
  F.setOpen(y, 38, 17, false);
  for (let n = 0; n < 3; n++) F.put(y.holders, row(y, 38, 13), F.DEADFALL);
  F.stepTo(y, 25);
  F.setOpen(y, 38, 13, true);
  F.stepTo(y, 50);
  expect(y.holders.out[row(y, 38, 13)]).toBe(F.DEADFALL);
  expect(y.item[F.at(y, 38, 14)]).toBe(F.NONE);
  must(y, { do: "hop", ...spring, item: null });
  const back = backFromSave(y);
  F.stepTo(back, 100);
  expect(F.held(back.holders, row(back, 38, 17), F.DEADFALL)).toBe(3);
});

test.each([3, 4])(
  "Clear this line follows a pickup %i tiles away from either end, skipping crossed belts",
  (pickup) => {
    const from = 15 - pickup;
    const y = designYard();
    for (let z = from; z <= 19; z++) {
      if (z === 15) continue;
      put(y, "belt", 38, z, 0);
      y.item[F.at(y, 38, z)] = z === from ? plank : F.DEADFALL;
    }
    y.item[F.at(y, 38, 19)] = F.NONE;
    must(y, { do: "build", kind: "leapfrog", ...spring, dir: 1, pickup, reach: 3 });
    const expected = [from, 15, 19].map((z) => F.at(y, 38, z));
    for (const at of expected) expect(F.beltLine(y, at).toSorted((a, b) => a - b)).toEqual(expected);
    F.stepTo(y, 2);
    expect(y.holders.also[row(y, 38, 15)]).toBe(plank);
    expect(F.clearLine(y, 38, from)).toEqual({ items: 1, carriers: 3 });
    expect(y.holders.also[row(y, 38, 15)]).toBe(F.NONE);
    for (let z = from + 1; z < 19; z++) if (z !== 15) expect(y.item[F.at(y, 38, z)]).toBe(F.DEADFALL);
  },
);

test("a longer pickup reaches only the outlet of a large machine, across another machine", () => {
  const y = designYard(10);
  y.open = { ...y.open, depot: 1000 };
  put(y, "smelter", 34, 14, 0);
  put(y, "mill", 36, 14, 1);
  tell(y, 36, 14, "plank");
  for (const z of [14, 15]) {
    must(y, { do: "build", kind: "leapfrog", x: 38, y: z, dir: 0, pickup: 3 });
    put(y, "crate", 40, z, 0);
    F.setOpen(y, 40, z, false);
  }
  const r = row(y, 34, 14);
  y.holders.out[r] = F.item("copper");
  F.stepTo(y, 30);
  expect(F.held(y.holders, row(y, 40, 14), F.item("copper"))).toBe(1);
  expect(y.holders.count[row(y, 40, 15)]).toBe(0);
  expect(y.holders.count[row(y, 36, 14)]).toBe(0);
});

test("a grade III Arm at half speed pays both distances and keeps its clock", () => {
  const y = designYard();
  put(y, "belt", 38, 12, 0);
  must(y, { do: "build", kind: "leapfrog", ...spring, dir: 1, pickup: 3, reach: 3, grade: 3, clock: { n: 1, d: 2 } });
  put(y, "belt", 38, 19, 0);
  y.item[F.at(y, 38, 12)] = plank;
  F.stepTo(y, 23);
  expect(y.item[F.at(y, 38, 19)]).toBe(F.NONE);
  const back = backFromSave(y);
  F.step(back);
  expect(back.item[F.at(y, 38, 19)]).toBe(plank);
});

test("a measured block follows both ends at a distance and skips the belts below", () => {
  const y = designYard();
  put(y, "belt", 9, 9, 1);
  put(y, "belt", 9, 10, 1);
  put(y, "leapfrog", 12, 10, 0);
  put(y, "mill", 16, 10, 0);
  tell(y, 16, 10, "plank");
  put(y, "belt", 17, 10, 0);
  must(y, { do: "hop", x: 12, y: 10, pickup: 3, reach: 3, item: F.itemName(F.DEADFALL) });
  const block = [9, 12, 16].map((x) => F.at(y, x, 10));
  expect(keep(y, block)).toBeNull();
  const d = y.designs.at(-1);
  if (!d) throw new Error("Missing design");
  expect(F.designReading(d)).toMatchObject({ ins: [{ item: F.DEADFALL, a: 25 }], outs: [{ item: plank, a: 25 }] });
});

test("a pickup off the edge cannot wrap to an aim on the previous row", () => {
  const y = designYard();
  put(y, "leapfrog", 1, 15, 0);
  must(y, { do: "hop", x: 1, y: 15, pickup: 3 });
  expect(F.pickupOf(y, F.at(y, 1, 15))).toBe(-1);
  expect(F.readCommand({ do: "hop", tick: 0, x: 1, y: 15, pickup: 2 })).not.toBeNull();
});

test("two Arms at the same outlet take turns as they become free, nearest first", () => {
  const y = designYard();
  put(y, "crate", 38, 12, 1);
  put(y, "leapfrog", 38, 13, 1);
  must(y, { do: "hop", x: 38, y: 13, reach: 2 });
  must(y, { do: "build", kind: "leapfrog", ...spring, dir: 1, pickup: 3, reach: 2 });
  for (const z of [16, 18]) {
    put(y, "crate", 38, z, 1);
    F.setOpen(y, 38, z, false);
  }
  for (let n = 0; n < 12; n++) F.put(y.holders, row(y, 38, 12), plank);
  F.step(y);
  expect(y.holders.also[row(y, 38, 13)]).toBe(plank);
  expect(y.holders.also[row(y, 38, 15)]).toBe(F.NONE);
  F.stepTo(y, 200);
  const a = F.held(y.holders, row(y, 38, 16), plank);
  const b = F.held(y.holders, row(y, 38, 18), plank);
  expect(a).toBeGreaterThan(b);
  expect(b).toBeGreaterThan(0);
  expect(a + b).toBe(12);
});

test("a charger hands a flat cell to a distant Arm before taking it back for charging", () => {
  const y = designYard(10);
  put(y, "charger", 34, 14, 0);
  must(y, { do: "build", kind: "leapfrog", x: 38, y: 14, dir: 0, pickup: 3 });
  put(y, "crate", 40, 14, 0);
  F.setOpen(y, 40, 14, false);
  const r = row(y, 34, 14);
  y.holders.out[r] = F.CHARGED.plain;
  F.stepTo(y, 20);
  expect(F.held(y.holders, row(y, 40, 14), F.CHARGED.plain)).toBe(1);
  expect(y.holders.making[r]).toBe(F.NONE);
});

test.each([1, 5, 9])("a grade %i joiner does not wait on a rejected item for an Arm overhead", (grade) => {
  const y = designYard();
  put(y, "pylon", 37, 14, 0);
  put(y, "crate", 38, 11, 1);
  put(y, "belt", 38, 12, 1, grade);
  put(y, "crate", 36, 13, 0);
  put(y, "belt", 37, 13, 0, grade);
  put(y, "joiner", 38, 13, 0, grade);
  put(y, "belt", 39, 13, 0, grade);
  put(y, "crate", 40, 13, 0);
  F.setOpen(y, 40, 13, false);
  must(y, { do: "build", kind: "leapfrog", ...spring, dir: 1, pickup: 3, item: "plank" });
  put(y, "crate", 38, 17, 1);
  const ingot = F.item("ingot");
  F.put(y.holders, row(y, 38, 11), F.DEADFALL);
  for (let n = 0; n < 12; n++) F.put(y.holders, row(y, 36, 13), ingot);
  F.stepTo(y, 250);
  expect(F.held(y.holders, row(y, 40, 13), ingot)).toBe(12);
  expect(y.item[F.at(y, 38, 12)]).toBe(F.DEADFALL);
  expect(F.status(y, F.at(y, 38, 12))?.trouble).toBe(true);
});

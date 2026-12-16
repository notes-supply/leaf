import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { designYard, gearMill, put } from "./designed.ts";

const ore = F.item("ore");
const row = (y: F.Yard, x: number, z: number) => F.holderOf(y, F.at(y, x, z));
function inside(y: F.Yard, x = 38, z = 15): F.Factory {
  const f = F.roomAtTile(y, F.at(y, x, z));
  if (!f) throw new Error("Missing floor");
  return f;
}
function across(n = 40, grade = 1) {
  const y = designYard();
  put(y, "factory", 38, 15, 0);
  const { floor } = inside(y);
  for (let x = 1; x < floor.land.w - 1; x++) put(floor, "belt", x, 7, 0, grade);
  put(y, "crate", 36, 15, 0);
  put(y, "belt", 37, 15, 0, grade);
  for (let j = 0; j < n; j++) F.put(y.holders, row(y, 36, 15), ore);
  return y;
}
const take = (y: F.Yard, x: number) =>
  F.held(y.holders, row(y, x, 15), ore) + Number(y.holders.out[row(y, x, 15)] === ore);
const run = (y: F.Yard, n: number) => {
  for (let j = 0; j < n; j++) F.step(y);
};
function total(y: F.Yard) {
  const f = inside(y);
  return (
    take(y, 36) +
    take(y, 39) +
    f.ports.reduce((n, p) => n + p.count, 0) +
    [y, f.floor].reduce((n, t) => n + t.item.filter((i) => i === ore).length, 0)
  );
}

describe("Factories with live floors", () => {
  test("each commission opens another size with a separate connection for each tile on each face", () => {
    for (const [j, size] of F.FACTORY_SIZES.entries()) {
      const y = designYard(size.tier);
      expect(F.locked(y.open, { build: F.kind(size.kind) })).not.toBeNull();
      const open = designYard(size.tier + 1);
      put(open, size.kind, 38, 15, 0);
      const f = inside(open);
      expect([f.floor.land.w - 2, f.floor.land.h - 2]).toEqual([size.w, size.h]);
      expect(new Set(f.ports.map((p) => p.wall)).size).toBe(4 * (j + 1));
      expect(F.yardAt(open, f.floor.site)).toBe(f.floor);
      expect(open.outposts).toHaveLength(0);
      for (const nested of [F.FACTORY1, F.FACTORY2, F.FACTORY3, F.BOX])
        expect(F.build(f.floor, nested, 2, 2, 0, Infinity).ok).toBeFalse();
    }
  });
  test("nothing disappears into an empty shell", () => {
    const y = designYard();
    put(y, "factory", 38, 15, 0);
    put(y, "crate", 37, 15, 0);
    F.put(y.holders, row(y, 37, 15), ore);
    run(y, 16);
    expect(take(y, 37)).toBe(1);
  });
  test("a closed exit backs up the real line. Reconnecting it sends all the ore home", () => {
    const y = across();
    run(y, 230);
    expect(inside(y).floor.item.includes(ore)).toBeTrue();
    expect(take(y, 36)).toBeGreaterThan(0);
    expect(total(y)).toBe(40);
    put(y, "crate", 39, 15, 0);
    run(y, 250);
    expect(take(y, 39)).toBe(40);
    expect(total(y)).toBe(40);
  });
});

test("a jam across a wall and a part tick on its clock survive closing and reopening the Works", () => {
  const y = across(40, 5),
    f = inside(y);
  F.setClocks(y, [f.tile], { n: 1, d: 2 });
  run(y, 121);
  const text = F.encode(y);
  const other = F.decode(text, y.land);
  if (!other) throw new Error("Cannot reopen a factory");
  expect(inside(other).floor.site).toBe(f.floor.site);
  expect(F.check(other)).toBe(F.check(y));
  expect(total(other)).toBe(40);
  expect(F.encode(other)).toBe(text);
  for (const a of [y, other]) put(a, "crate", 39, 15, 0);
  for (let j = 0; j < 180; j++) {
    F.step(y);
    F.step(other);
    expect(total(other)).toBe(40);
    expect(F.check(other)).toBe(F.check(y));
  }
  expect(take(other, 39)).toBe(40);
  expect(F.bytesHeld(other)).toBeGreaterThan(F.bytesHeld(designYard()));
});

function ask(y: F.Yard, what: Record<string, unknown>, coins = Infinity) {
  const cmd = F.readCommand({ ...what, tick: y.tick, id: "try" + y.rev });
  if (!cmd) throw new Error(JSON.stringify(what));
  const read = F.readCommand(F.writeCommand(cmd));
  if (!read) throw new Error("Missing command");
  return F.play(y, read, coins);
}
function ok(y: F.Yard, what: Record<string, unknown>) {
  const r = ask(y, what);
  if ("refused" in r) throw new Error(r.why);
  return r;
}
function saved(y: F.Yard) {
  const f = inside(y);
  ok(y, { do: "saveFactory", name: "Ore run", site: f.floor.site, price: 0, version: 0, update: [] });
  const plan = F.savedFactory(y, f.plan);
  if (!plan) throw new Error("not saved");
  return plan;
}

test("ten copies each keep their own cargo. A new edition reaches only the floors picked", () => {
  const y = across(40);
  run(y, 130);
  const plan = saved(y);
  const price = F.factoryPrice(y, plan);
  expect(price).toBeGreaterThan(0);
  const copies: F.Factory[] = [];
  for (let n = 0; n < 9; n++) {
    const x = 28 + n;
    const built = ok(y, { do: "build", kind: "factory", design: plan.id, version: plan.version, x, y: 12, dir: n % 4 });
    expect(built.coins?.at(-1)?.amount).toBe(-price);
    const other = inside(y, x, 12);
    expect(other.floor.item.includes(ore)).toBeFalse();
    expect(other.ports.every((p) => !p.count)).toBeTrue();
    copies.push(other);
  }
  const f = inside(y);
  const at = F.at(f.floor, 3, 3);
  ok(y, { do: "build", kind: "bench", site: f.floor.site, x: 3, y: 3, dir: 0 });
  expect(copies.every((c) => c.floor.kind[at] === F.NONE)).toBeTrue();
  const targets = copies.slice(0, 2);
  const current = F.floorPlan(f, "Better", true);
  if (!current) throw new Error("No edition");
  const quote = F.factoryQuote(y, current, targets);
  const revision = {
    do: "saveFactory",
    site: f.floor.site,
    name: "Better",
    version: 1,
    update: targets.map(F.factoryId),
    price: quote.price,
  };
  const before = F.encode(y);
  expect(ask(y, revision, 0)).toHaveProperty("refused");
  expect(F.encode(y)).toBe(before);
  ok(y, revision);
  expect(targets.every((c) => c.floor.kind[at] === F.BENCH && c.version === 2)).toBeTrue();
  expect(copies.slice(2).every((c) => c.floor.kind[at] === F.NONE && c.version === 1)).toBeTrue();
  expect(total(y)).toBe(40);
  const again = F.decode(F.encode(y), y.land);
  if (!again) throw new Error("Missing copies");
  expect(F.check(again)).toBe(F.check(y));
  expect(again.factoryPlans[0]?.name).toBe("Better");
  expect(F.encode(y, { names: false })).not.toContain("Better");
  const target = inside(again, 31, 12);
  ok(again, {
    do: "fitFactory",
    factory: F.factoryId(target),
    plan: plan.id,
    version: 2,
    price: F.factoryQuote(again, current, [target]).price,
  });
  expect(target.floor.kind[at]).toBe(F.BENCH);
  expect(inside(again, 32, 12).floor.kind[at]).toBe(F.NONE);
});

test("Reaching a floor by command charges the yard, and Undo after reloading finds that same floor", () => {
  const y = designYard();
  ok(y, { do: "build", kind: "factory", x: 38, y: 15, dir: 0 });
  const f = inside(y);
  const did = ok(y, { do: "build", kind: "bench", x: 5, y: 5, dir: 0, site: f.floor.site });
  expect(did.coins?.at(-1)?.amount).toBe(-F.price(F.BENCH, 1));
  const other = F.decode(F.encode(y), y.land);
  if (!other) throw new Error("Missing yard");
  const t = F.at(f.floor, 5, 5);
  expect(inside(other).floor.kind[t]).toBe(F.BENCH);
  ok(other, { do: "undo", entry: other.history.at(-1)?.id });
  expect(inside(other).floor.kind[t]).toBe(F.NONE);
  ok(other, { do: "redo", entry: other.redo.at(-1)?.id });
  expect(inside(other).floor.kind[t]).toBe(F.BENCH);
});

test("the three sizes share their parent's power and slot allowance. A shell never runs past full speed", () => {
  const y = designYard();
  for (const [j, size] of F.FACTORY_SIZES.entries()) {
    put(y, size.kind, 38, 12 + j * 3, 0);
    const f = inside(y, 38, 12 + j * 3);
    const { floor } = f;
    const [x, z] = floor.land.depot;
    put(floor, "bench", x, z, 0);
    const i = F.at(floor, x, z);
    expect(F.slotsUsed(floor)).toBe(j);
    expect(F.clocksRefusal(y, [f.tile], { n: 2, d: 1 })).not.toBeNull();
    F.placeClocks(y, [[f.tile, { n: 2, d: 1 }]]);
    expect(F.clockAt(y.holders, F.holderOf(y, f.tile))).toBeNull();
    F.setClocks(floor, [i], { n: 3, d: 2 });
    expect(F.slotsUsed(y)).toBe(j + 1);
  }
  F.step(y);
  expect(F.power(y).supply).toBe(y.open.depot);
  expect(y.demand).toBe(3 * F.drawAt(4 * F.POWER, { n: 3, d: 2 }));
});

test("a bench takes bricks and ingots through separate walls and delivers real gears to the yard", () => {
  const y = designYard();
  gearMill(y);
  run(y, 310);
  expect(y.depot[F.item("gear")]).toBeGreaterThan(0);
  const save = F.encode(y);
  const other = F.decode(save, y.land);
  if (!other) throw new Error("Missing yard");
  run(other, 100);
  run(y, 100);
  expect(F.check(other)).toBe(F.check(y));
});

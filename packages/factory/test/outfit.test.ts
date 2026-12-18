import { expect, test } from "bun:test";

import { gearName, lessonKey, patterns, products } from "@sequoia-leaf/factory/field.ts";

import * as F from "../src/index.ts";
import { wireOf } from "../src/wire.ts";
import { bareLand } from "./land.ts";

const land = bareLand(32, 22, [], [28, 18]);
function yard(tier: number) {
  const y = F.create({ land, tier: tier + 1, seed: 1 });
  expect(y.done.some((g) => F.GOALS[g]?.equipment)).toBe(false);
  y.history = [];
  y.board = [];
  return y;
}

test("drawings add goods and studies after the existing numbers and cover each tier", () => {
  const keys = products.map(gearName);
  expect(F.ITEMS.slice(-keys.length)).toEqual(keys);
  expect(F.GOALS.slice(-keys.length).map((g) => g.id)).toEqual(keys);
  expect(F.RESEARCH.slice(-keys.length).map((r) => r.id)).toEqual(keys);
  expect(new Set(keys).size).toBe(keys.length);
  expect(new Set(products.map((id) => patterns[id].tier))).toEqual(new Set(F.TIERS.map((_, i) => i)));
});

test("a sample starts one drawing, removing it and queuing it again never pays twice", () => {
  const y = yard(0),
    design = F.goal("fieldsling");
  expect(F.study(y, design)).toBe(true);
  F.learnFromMakers(y, [lessonKey("clock", "burr")]);
  expect(y.got[design]?.[F.item("plank")]).toBe(1);
  expect(F.unstudy(y, design)).toBe(true);
  expect(F.study(y, design)).toBe(true);
  F.learnFromMakers(y, [lessonKey("clock", "burr")]);
  const saved = F.decode(F.encode(y), land);
  if (!saved) throw Error("Could not reopen the design");
  F.deliver(saved, F.item("plank"), 2);
  expect(saved.open.done[design]).toBe(0);
  const next = F.decode(F.encode(saved), land);
  expect(next?.got[design]?.[F.item("plank")]).toBe(3);
  F.deliver(saved, F.item("plank"), 1);
  expect(saved.open.done[design]).toBe(1);
  expect(saved.depot[F.item("plank")]).toBe(3);
});

for (const piece of products) {
  const { tier, name } = patterns[piece];
  test("Tier " + tier + " · study and make one " + name + " without taking over an automatic line", () => {
    const y = yard(tier);
    const id = gearName(piece),
      item = F.item(id),
      design = F.goal(id);
    const r = F.RECIPE[item];
    if (!r) throw Error("No recipe for " + piece);
    const [x, z] = [8, 9];
    const made = F.build(y, r.by, x, z, 0, Infinity);
    if (!made.ok) throw Error(made.why);
    expect(F.setRecipe(y, x, z, item)).not.toBeNull();
    expect(F.study(y, design)).toBe(true);
    const want = F.GOALS[design]?.want;
    for (const n of F.ALL_ITEMS) {
      const count = want?.[n] ?? 0;
      if (!count) continue;
      if (tier < 3) F.deliver(y, n, count);
      else F.giveResearch(y, design, n, count);
    }
    expect(y.open.done[design]).toBe(1);
    const auto = wireOf(y).recipes[r.by] ?? [];
    expect(auto.some((recipe) => F.ITEM_INFO[recipe.out]?.equipment)).toBe(false);
    expect(F.setRecipe(y, x, z, item)).toBeNull();
    y.lit.fill(1);
    y.powered = true;
    F.changed(y);
    const i = F.at(y, x, z),
      row = F.holderOf(y, i);
    for (const [at, n] of r.from.entries()) {
      if (F.RECIPE[n]) expect(F.locked(y.open, { make: n })).toBeNull();
      for (let left = r.need[at] ?? 0; left > 0; left--) F.put(y.holders, row, n);
    }
    for (let tick = 0; tick < r.ticks + 15; tick++) F.step(y);
    expect(y.holders.out[row]).toBe(item);
    expect(y.set[i]).toBe(F.NONE);
    expect(y.holders.more[row]).toBe(0);
    const saved = F.decode(F.encode(y), land);
    if (!saved) throw Error("Lost the finished order");
    expect(saved.holders.out[F.holderOf(saved, i)]).toBe(item);
  });
}

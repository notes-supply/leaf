import { expect, test } from "bun:test";

import { productionFor } from "../src/accolades.ts";
import * as F from "../src/index.ts";
import { fullYard, startLine } from "./every-good.ts";
import { bareLand } from "./land.ts";

test("one plot earns both accolades, splitting the lines earns only Makes Everything", () => {
  const { y, last } = fullYard();
  expect(F.FACTORY.awards?.(y)).toEqual(["makes-everything", "all-on-one-plot"]);
  y.land.plot[last] = 1;
  expect(F.FACTORY.awards?.(y)).toEqual(["makes-everything"]);
});

test("a workshop between batches still makes the good it sent down its belt", () => {
  const { y, last } = fullYard();
  const beacon = F.item("beacon");
  F.place(y, last + 1, F.BELT, 0);
  F.rewire(y);
  const recipe = F.recipeFor(beacon);
  if (!recipe) throw new Error("Missing recipe");
  for (let t = 1; t < recipe.ticks; t++) F.step(y);
  expect(y.item[last + 1]).toBe(beacon);
  expect(F.status(y, last)?.state).toBe("waiting");
  expect(F.FACTORY.awards?.(y)).toEqual(["makes-everything", "all-on-one-plot"]);
});

test("after a reload the parts left from a turbine batch exceed a Spark folio's gear limit", () => {
  const y = F.create({ land: bareLand(13, 9, [], [9, 4]), tier: F.TIERS.length, seed: 1 });
  const i = F.at(y, 7, 4);
  F.place(y, i, F.WORKSHOP, 0, 2);
  const r = F.holderOf(y, i);
  F.put(y.holders, r, F.item("girder"));
  F.put(y.holders, r, F.item("gear"), 8);
  F.put(y.holders, r, F.item("coil"), 4);
  const turbine = F.item("turbine");
  for (let t = 0; t < 100 && !y.depot[turbine]; t++) F.step(y);
  expect(y.depot[turbine]).toBe(1);
  const fresh = F.decode(F.encode(y), y.land);
  if (!fresh) throw new Error("Unreadable yard");
  F.step(fresh);
  expect(F.status(fresh, i)?.state).toBe("starved");
  expect(productionFor([turbine])(fresh)).toContain("makes-everything");
  expect(productionFor([F.item("spark")])(fresh)).toEqual([]);
});

test("a full belt counts the finished batch without crediting a newly selected recipe", () => {
  const { y, last } = fullYard();
  F.place(y, last + 1, F.BELT, 0);
  y.item[last + 1] = F.item("beacon");
  F.rewire(y);
  for (let t = 0; t < 100 && F.status(y, last)?.state === "working"; t++) F.step(y);
  expect(F.status(y, last)?.waitingOut).toBe(F.item("beacon"));
  expect(F.FACTORY.awards?.(y)).toContain("makes-everything");
  const crab = F.item("crab");
  F.vacate(y, y.set.indexOf(crab));
  expect(F.setRecipe(y, last % y.land.w, Math.floor(last / y.land.w), crab)).toBeNull();
  F.rewire(y);
  expect(productionFor([crab])(y)).toEqual([]);
});

test("one missing good, even with its recipe selected and old stock, cannot earn either accolade", () => {
  const { y, last } = fullYard();
  y.depot[F.item("beacon")] = 1;
  F.tipOut(y, last % y.land.w, Math.floor(last / y.land.w));
  F.step(y);
  expect(F.FACTORY.awards?.(y)).toEqual(["model-beacon"]);
});

test("a charger between cells counts, an empty new charger does not", () => {
  const { y } = fullYard();
  const i = y.kind.indexOf(F.CHARGED.by);
  const to = F.portTo(y, i, 0);
  F.place(y, to, F.BELT, 0);
  F.rewire(y);
  for (let t = 0; t < F.CHARGE.ticks; t++) F.step(y);
  expect(y.item[to]).toBe(F.CHARGED.gives);
  expect(F.status(y, i)?.state).toBe("waiting");
  expect(F.FACTORY.awards?.(y)).toContain("makes-everything");
  F.place(y, i, F.CHARGED.by, 0);
  F.rewire(y);
  expect(F.FACTORY.awards?.(y)).toEqual([]);
});

test("an unpowered line cannot finish the catalogue", () => {
  const { y, last } = fullYard();
  y.lit[last] = 0;
  F.rewire(y);
  expect(F.FACTORY.awards?.(y)).toEqual([]);
});

test("a running Modular Machine makes its parts on the shell's plot", () => {
  const { y, last } = fullYard();
  const part = F.item("beacon");
  const recipe = F.recipeFor(part);
  if (!recipe) throw new Error("Missing recipe");
  const factory = F.kind("factory");
  F.place(y, last, factory, 0);
  const { floor } = F.makeFactory(y, last, factory, -1);
  const i = F.at(floor, 4, 4);
  startLine(floor, i, recipe);
  F.rewire(y);
  F.step(y);
  expect(F.FACTORY.awards?.(y)).toEqual(["makes-everything", "all-on-one-plot"]);
  y.land.plot[last] = 1;
  expect(F.FACTORY.awards?.(y)).toEqual(["makes-everything"]);
  y.lit[last] = 0;
  F.rewire(y);
  expect(F.FACTORY.awards?.(y)).toEqual([]);
});

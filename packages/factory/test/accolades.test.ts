import { expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { fullYard, startLine } from "./every-good.ts";

test("one plot earns both accolades, splitting the lines earns only Makes Everything", () => {
  const { y, last } = fullYard();
  expect(F.FACTORY.awards?.(y)).toEqual(["makes-everything", "all-on-one-plot"]);
  y.land.plot[last] = 1;
  expect(F.FACTORY.awards?.(y)).toEqual(["makes-everything"]);
});

test("one missing good, even with its recipe selected and old stock, cannot earn either accolade", () => {
  const { y, last } = fullYard();
  y.depot[F.item("beacon")] = 1;
  F.tipOut(y, last % y.land.w, Math.floor(last / y.land.w));
  F.step(y);
  expect(F.FACTORY.awards?.(y)).toEqual(["model-beacon"]);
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

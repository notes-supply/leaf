import { expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { INLINE, mostHeld } from "../src/stock.ts";
import { wireOf } from "../src/wire.ts";
import { put, take } from "../src/yard.ts";

function another(y: F.Yard): number {
  const w = y.land.w;
  for (let t = 0; t < y.kind.length; t++) {
    if (y.kind[t] !== F.NONE) continue;
    const x = t % w,
      z = Math.floor(t / w);
    if (F.refusal(y, F.CRATE, x, z, Infinity) === null && F.build(y, F.CRATE, x, z, 0, Infinity).ok) return t;
  }
  throw Error("No room for crate");
}

test("all recipes, fuels and growing inputs fit before the clock begins", () => {
  for (const recipe of F.RECIPES_N) expect(recipe.from.length).toBeLessThanOrEqual(INLINE);
  for (const burner of F.BURNS) expect(burner?.fuels.length ?? 0).toBeLessThanOrEqual(INLINE);
  for (const grower of F.GROW_OF) expect(grower?.takes.length ?? 0).toBeLessThanOrEqual(INLINE);
});

test("stock survives growing the table, moving a mixed crate over a removed row, and reading the save", () => {
  const y = F.create({ tier: 10, seed: 3 });
  const first = another(y),
    base = F.holderOf(y, first);
  put(y.holders, base, 0, 4096);
  expect(F.held(y.holders, base, 0)).toBe(4096);
  for (let i = 0; i < 80; i++) another(y);
  expect(F.held(y.holders, base, 0)).toBe(4096);
  const last = another(y),
    r = F.holderOf(y, last);
  const a = F.ITEM_COUNT - 1;
  for (let n = a; n >= 0; n--) put(y.holders, r, n);
  put(y.holders, r, a, 1024);
  put(y.holders, r, 0, 1024);
  put(y.holders, r, 3, 510);
  expect(mostHeld(y.holders, r)).toBe(0);
  take(y.holders, r, 0, 765);
  expect(mostHeld(y.holders, r)).toBe(a);
  take(y.holders, r, 0, 400);
  expect(F.held(y.holders, r, 0)).toBe(0);
  expect(F.held(y.holders, r, 3)).toBe(511);
  expect(F.remove(y, first % y.land.w, Math.floor(first / y.land.w)).ok).toBe(true);
  expect(F.holderOf(y, last)).toBe(base);
  const replacement = another(y);
  expect(y.holders.count[F.holderOf(y, replacement)]).toBe(0);
  const back = F.decode(F.encode(y));
  if (!back) throw Error("Could not read the crate");
  const row = F.holderOf(back, last);
  expect(back.holders.kinds[row]).toBe(a);
  for (let n = 0; n <= a; n++)
    expect(F.held(back.holders, row, n)).toBe(n === 0 ? 0 : n === 3 ? 511 : n === a ? 1025 : 1);
  expect(F.check(back)).toBe(F.check(y));
});

test("large stacks of charged cells all drop one bar and combine with plain cells", () => {
  const y = F.create({ tier: 10, seed: 3 });
  const r = F.holderOf(y, another(y)),
    h = y.holders;
  const cells = [F.CHARGED.plain, ...F.CHARGED.bars];
  for (const n of cells) put(h, r, n, 1024);
  F.beat(y, wireOf(y));
  expect(cells.map((n) => F.held(h, r, n))).toEqual([2048, 1024, 1024, 0]);
  expect(h.count[r]).toBe(4096);
  expect(h.kinds[r]).toBe(3);
  expect(mostHeld(h, r)).toBe(F.CHARGED.plain);
});

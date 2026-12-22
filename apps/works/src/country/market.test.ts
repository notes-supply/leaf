import { describe, expect, test } from "bun:test";

import { goodsForMarks, marksForGoods } from "@sequoia-leaf/core";
import { marksAt } from "@sequoia-leaf/core/keepers.ts";

import { shopsAt } from "./market.ts";

describe("Town trades", () => {
  test("a load for the building opens the printer, then every trade can open in every town", () => {
    expect(shopsAt(0)).toBe(0);
    expect(shopsAt(marksForGoods(10))).toBe(1);
    for (let shop = 0; shop < 8; shop++) {
      const threshold = 1 + 2 * shop;
      expect(shopsAt(marksForGoods(goodsForMarks(threshold) - 1))).toBe(shop);
      expect(shopsAt(marksForGoods(goodsForMarks(threshold)))).toBe(shop + 1);
    }
    expect(shopsAt(14)).toBe(7);
    expect(shopsAt(15)).toBe(8);
    expect(shopsAt(2187)).toBe(8);
  });
  test("a half load counts towards the next door, together with sales to the building", () => {
    const trade = { filled: 0, orderGoods: 23, order: { given: { glass: 23 } }, built: { all: { plank: 6 } } };
    expect(marksAt(trade)).toBe(1);
    const kept = { ...trade, streetCredit: goodsForMarks(5) - 20 };
    expect(marksAt(kept)).toBe(5);
    expect(shopsAt(marksAt(kept))).toBe(3);
  });
});

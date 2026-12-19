import { describe, expect, test } from "bun:test";

import { POST_RUNS, postGoods, postMarks } from "@sequoia-leaf/core";
import { marksAt } from "@sequoia-leaf/core/keepers.ts";

import { shopsAt, stampInk } from "./market.ts";
import { PASSENGERS, postPassenger } from "./passengers.ts";

describe("Town trades", () => {
  test("a first letter or a load for the building opens the printer, then every trade can open in every town", () => {
    expect(shopsAt(0)).toBe(0);
    expect(shopsAt(postMarks(1, 0))).toBe(1);
    expect(shopsAt(postMarks(0, 10))).toBe(1);
    expect(shopsAt(postMarks(1, postGoods(2)))).toBe(2);
    for (let shop = 0; shop < 8; shop++) {
      const threshold = 1 + 2 * shop;
      expect(shopsAt(postMarks(0, postGoods(threshold) - 1))).toBe(shop);
      expect(shopsAt(postMarks(0, postGoods(threshold)))).toBe(shop + 1);
      expect(shopsAt(postMarks(1, postGoods(threshold - 1)))).toBe(shop + 1);
    }
    expect(shopsAt(14)).toBe(7);
    expect(shopsAt(15)).toBe(8);
    expect(shopsAt(2187)).toBe(8);
  });
  test("a half load counts towards the next door, together with letters and sales to the building", () => {
    const trade = { filled: 0, orderGoods: 23, order: { given: { glass: 23 } }, built: { all: { plank: 6 } } };
    expect(marksAt(trade, 0)).toBe(1);
    expect(marksAt(trade, 1)).toBe(2);
    const kept = { ...trade, streetCredit: postGoods(5) - 20 };
    expect(marksAt(kept, 1)).toBe(6);
    expect(shopsAt(marksAt(kept, 1))).toBe(3);
  });
  test("every square gives every passenger a turn before one rides again", () => {
    const count = PASSENGERS.letters.length;
    for (let from = 0; from < 12; from++) {
      const first = Array.from({ length: count }, (_, n) => postPassenger(from, n + 1));
      expect(new Set(first)).toEqual(new Set(PASSENGERS.letters));
      expect(postPassenger(from, count + 1)).toEqual(postPassenger(from, 1));
    }
  });
  test("the stamp is coloured from the first completed run until the last makes it gold", () => {
    expect(stampInk(0)).toBe("empty");
    expect(stampInk(1)).toBe("colour");
    expect(stampInk(POST_RUNS - 1)).toBe("colour");
    expect(stampInk(POST_RUNS)).toBe("gold");
  });
});

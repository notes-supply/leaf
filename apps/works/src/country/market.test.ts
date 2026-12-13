import { describe, expect, test } from "bun:test";

import { POST_RUNS, postMarks } from "@sequoia-leaf/core";
import { nextShop } from "@sequoia-leaf/core/keepers.ts";

import { shopsAt, stampInk } from "./market.ts";
import { PASSENGERS, postPassenger } from "./passengers.ts";

describe("The market outside the square", () => {
  test("a first letter or a load for the building opens the printer, then the street fills from the square", () => {
    expect(shopsAt(0, 8)).toBe(0);
    expect(shopsAt(postMarks(1, 0, 0, 0), 8)).toBe(1);
    expect(shopsAt(postMarks(0, 10, 0, 0), 8)).toBe(1);
    expect(shopsAt(postMarks(1, 10, 0, 10), 8)).toBe(2);
    expect(shopsAt(postMarks(0, 0, 0, 900), 8)).toBe(5);
    expect(shopsAt(postMarks(0, 0, 1, 0), 8)).toBe(3);
    expect(shopsAt(2186, 8)).toBe(7);
    expect(shopsAt(2187, 8)).toBe(8);
  });
  test("a half load counts towards the next door, together with letters and sales to the building", () => {
    const trade = { filled: 0, orderGoods: 23, order: { given: { glass: 23 } }, built: { all: { plank: 6 } } };
    expect(nextShop(trade, 0, 8)).toEqual({ shop: 1, name: "Bakery", goods: 1, letters: 1 });
    expect(nextShop(trade, 1, 8)).toMatchObject({ shop: 2, goods: 51, letters: 6 });
    expect(nextShop({ ...trade, orderGoods: 24 }, 0, 8)).toMatchObject({ shop: 2, goods: 60, letters: 6 });
    expect(nextShop({ ...trade, order: null, filled: 1 }, 0, 8)).toMatchObject({ shop: 3, goods: 151, letters: 16 });
    expect(nextShop(undefined, 0, 8)).toMatchObject({ shop: 0, goods: 10, letters: 1 });
  });
  test("a short street never promises a plot past its last one", () => {
    expect(nextShop(undefined, 81, 5)).toBeNull();
    expect(nextShop(undefined, 0, 0)).toBeNull();
    expect(nextShop(undefined, 2187, 8)).toBeNull();
    expect(shopsAt(40000, 5)).toBe(5);
    expect(shopsAt(10, 0)).toBe(0);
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

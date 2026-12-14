import { expect, test } from "bun:test";

import { shortCoins } from "./say.ts";

test("the Coin total beside a name stays exact through five digits and rounds across units", () => {
  expect([0, 10_813, 99_999, 100_000, 999_499, 999_500, 3_000_000, 1_123_456_789, 1e12].map(shortCoins)).toEqual([
    "0",
    "10,813",
    "99,999",
    "100k",
    "999k",
    "1m",
    "3m",
    "1.12b",
    "1t",
  ]);
});

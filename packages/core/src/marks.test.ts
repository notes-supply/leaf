import { expect, test } from "bun:test";

import { goodsForMarks, marksAt, marksForGoods, nextMark } from "./marks.ts";

test("orders and building goods earn the next mark together, at one cart more each time", () => {
  expect(goodsForMarks(0)).toBe(0);
  expect(goodsForMarks(1)).toBe(10);
  expect(goodsForMarks(2)).toBe(220);
  expect(goodsForMarks(3)).toBe(630);
  expect(goodsForMarks(2187)).toBe(478_100_070);
  for (let mark = 1; mark <= 2187; mark++) {
    const goods = goodsForMarks(mark);
    expect(marksForGoods(goods - 1)).toBe(mark - 1);
    expect(marksForGoods(goods)).toBe(mark);
  }
});

test("building goods, orders and earlier credit count together toward the next mark", () => {
  const board = { orderGoods: 23, order: { given: { glass: 10 } }, built: { all: { plank: 6 } } };
  expect(marksAt(board)).toBe(1);
  expect(nextMark(board)).toBe(goodsForMarks(2) - 29);
  const kept = { ...board, streetCredit: goodsForMarks(5) - 20 };
  expect(marksAt(kept)).toBe(5);
  expect(nextMark(kept)).toBe(goodsForMarks(6) - goodsForMarks(5) - 9);
});

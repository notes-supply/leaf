import { expect, test } from "bun:test";

import { POST, POST_RUNS, postBox, postGoods, postMarks, postTo } from "./post.ts";

test("a round reaches every square once, even after the country grows", () => {
  for (const towns of [2, 7, 8, 21, 64, 101]) {
    for (let n = 1; n <= POST_RUNS; n++) {
      const visited = new Set<number>();
      let at = 0;
      for (let i = 0; i < towns; i++) {
        visited.add(at);
        at = postTo(at, n, towns);
      }
      expect(visited.size).toBe(towns);
      expect(at).toBe(0);
    }
  }
});

test("each square uses every seal", () => {
  for (let from = 0; from < 12; from++) {
    const runs = Array.from({ length: POST_RUNS }, (_, i) => i + 1);
    expect(new Set(runs.map((n) => POST.boxes[postBox(from, n)]))).toEqual(new Set(POST.boxes));
  }
});

test("orders and building goods earn the next mark together, at one cart more each time", () => {
  expect(postGoods(0)).toBe(0);
  expect(postGoods(1)).toBe(10);
  expect(postGoods(2)).toBe(220);
  expect(postGoods(3)).toBe(630);
  expect(postGoods(2187)).toBe(478_100_070);
  for (let mark = 1; mark <= 2187; mark++) {
    const goods = postGoods(mark);
    expect(postMarks(0, goods - 1)).toBe(mark - 1);
    expect(postMarks(0, goods)).toBe(mark);
    expect(postMarks(2, goods)).toBe(mark + 2);
  }
});

import { expect, test } from "bun:test";

import { POST, POST_RUNS, postBox, postMarks, postPassenger, postTo } from "./post.ts";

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

test("each square sends every passenger once and uses every seal", () => {
  for (let from = 0; from < 12; from++) {
    const runs = Array.from({ length: POST_RUNS }, (_, i) => i + 1);
    expect(new Set(runs.map((n) => postPassenger(from, n)))).toEqual(new Set(POST.numbers));
    expect(new Set(runs.map((n) => POST.boxes[postBox(from, n)]))).toEqual(new Set(POST.boxes));
  }
});

test("an order closing keeps the festival and every new arrival still counts", () => {
  expect(postMarks(0, 0, 0, POST.goodsPerMark)).toBe(1);
  expect(postMarks(1, POST.goodsPerMark * 2, 0, 100000)).toBe(3 + POST_RUNS);
  expect(postMarks(1, POST.goodsPerMark * 2, 1, 0)).toBe(3 + POST_RUNS);
  expect(postMarks(2, POST.goodsPerMark * 2, 1, 0)).toBe(4 + POST_RUNS);
});

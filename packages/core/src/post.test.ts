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

test("every cart counts, including the end of one order and the start of the next", () => {
  expect(postMarks(0, 0, 0, 90)).toBe(9);
  expect(postMarks(0, 0, 0, 100)).toBe(10);
  expect(postMarks(0, 4, 0, 105)).toBe(10);
  expect(postMarks(0, 4, 1, 105)).toBe(10 + POST.marksPerOrder);
  expect(postMarks(0, 4, 1, 106)).toBe(11 + POST.marksPerOrder);
  expect(postMarks(1, 20, 1, 100_000)).toBe(10_003 + POST.marksPerOrder);
});

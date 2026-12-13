import { expect, test } from "bun:test";

import { POST, POST_RUNS, postBox, postPassenger, postTo } from "./post.ts";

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

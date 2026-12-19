import { expect, test } from "bun:test";

import { COLUMNS, constellation, fly } from "./kites.ts";

test("each sky can be drawn in one stroke with forks, no crossings and no repeated lines", () => {
  for (let town = 0; town < 16; town++) {
    for (const n of [1, 2, 15, 16, 1000000, 31635421, ...Array.from({ length: 60 }, (_, i) => i + 3)]) {
      const flight = constellation(town, n);
      const midpoints = new Set(
        flight.lines.map(([a, b]) =>
          [(a % COLUMNS) + (b % COLUMNS), Math.floor(a / COLUMNS) + Math.floor(b / COLUMNS)].join(),
        ),
      );
      expect(midpoints.size).toBe(flight.lines.length);
      expect(
        flight.lines.every(([a, b]) => Math.abs((a % COLUMNS) - (b % COLUMNS)) <= 1 && Math.abs(a - b) <= COLUMNS + 1),
      ).toBe(true);
      const stars = flight.lines.map(([, b]) => b);
      expect(new Set(stars).size).toBeLessThan(stars.length);
      expect(fly(flight, stars)?.done).toBe(true);
    }
  }
});

test("turn either way at a fork, undo a dead end, never fly back on a used line", () => {
  const sky = {
    start: 5,
    lines: [
      [5, 6],
      [6, 1],
      [1, 2],
      [2, 6],
      [6, 7],
    ],
  } as const;
  expect(fly(sky, [6, 7])?.stuck).toBe(true);
  expect(fly(sky, [6])?.next).toEqual([1, 2, 7]);
  expect(fly(sky, [6, 5])).toBeNull();
  expect(fly(sky, [7])).toBeNull();
  expect(fly(sky, [6, 2, 1, 6, 7])?.done).toBe(true);
});

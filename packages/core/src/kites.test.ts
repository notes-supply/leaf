import { expect, test } from "bun:test";

import { COLUMNS, constellation, fly, kiteBook } from "./kites.ts";

test("a town always has a next kite, even beyond the last shop and at the last exact mark", () => {
  expect(kiteBook(0)).toEqual({ last: 0, at: 0, left: 9 });
  expect(kiteBook(8).left).toBe(1);
  expect(kiteBook(9)).toEqual({ last: 1, at: 9, left: 27 });
  expect(kiteBook(2187)).toEqual({ last: 15, at: 2025, left: 117 });
  expect(kiteBook(2304)).toEqual({ last: 16, at: 2304, left: 297 });
  for (const n of [100, 1000000, 31635421]) {
    const at = 9 * n * n;
    expect(kiteBook(at - 1).left).toBe(1);
    expect(kiteBook(at).last).toBe(n);
    expect(kiteBook(at + 1).left).toBe(9 * (2 * n + 1) - 1);
  }
  const { last, left } = kiteBook(Number.MAX_SAFE_INTEGER);
  expect(left).toBeGreaterThan(0);
  expect(BigInt(Number.MAX_SAFE_INTEGER) + BigInt(left)).toBe(9n * BigInt(last + 1) ** 2n);
});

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

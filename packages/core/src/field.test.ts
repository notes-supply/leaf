import { expect, test } from "bun:test";

import {
  beasts,
  canMake,
  hitPower,
  isBook,
  makePiece,
  patterns,
  pieces,
  rankOf,
  startingGear,
  wearPiece,
} from "./field.ts";

test("the first shell teaches a new weapon at the garage and stays in the book", () => {
  const b = startingGear();
  expect(wearPiece(b, "hook")).toBe(false);
  expect(makePiece(b, "hook", "garage")).toBe(false);
  b.samples.burr++;
  expect(rankOf(b)).toBe(1);
  expect(makePiece(b, "hook", "clock")).toBe(false);
  expect(makePiece(b, "hook", "garage")).toBe(true);
  expect(b.samples.burr).toBe(1);
  expect(makePiece(b, "hook", "garage")).toBe(false);
  expect(wearPiece(b, "hook")).toBe(true);
  expect(hitPower(b, 3, false)).toBeGreaterThan(hitPower(b, 1, false));
  const fair = hitPower(b, 1, true);
  b.samples.hart = 50;
  expect(hitPower(b, 1, true)).toBe(fair);
  expect(hitPower(b, 1, false)).toBeGreaterThan(fair);
});
test("each workshop pattern has a path from a fresh book to a wearable piece", () => {
  for (const p of pieces) {
    const b = startingGear();
    const { bench } = patterns[p];
    if (bench) {
      expect(canMake(b, p)).toBe(false);
      for (const kind of beasts) b.samples[kind] = 4;
      expect(makePiece(b, p, bench)).toBe(true);
    }
    expect(wearPiece(b, p)).toBe(true);
    expect(isBook(JSON.parse(JSON.stringify(b)))).toBe(true);
  }
  const b = startingGear();
  b.outfit.weapon = "hammer";
  expect(isBook(b)).toBe(false);
  expect(isBook({ ...startingGear(), samples: { burr: -1 } })).toBe(false);
});

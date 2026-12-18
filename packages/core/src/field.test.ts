import { expect, test } from "bun:test";

import {
  collectPiece,
  hasLesson,
  hitPower,
  isBook,
  patterns,
  pieces,
  rankOf,
  showSample,
  startingGear,
  wearPiece,
} from "./field.ts";

test("a garage lesson needs a sample, keeps it and never grants free equipment", () => {
  const b = startingGear();
  expect(wearPiece(b, "hook")).toBe(false);
  expect(showSample(b, "garage", "burr")).toBe(false);
  b.samples.burr++;
  expect(rankOf(b)).toBe(1);
  expect(showSample(b, "garage", "burr")).toBe(true);
  expect(showSample(b, "garage", "burr")).toBe(false);
  expect(hasLesson(b.notes ?? 0, "mallet")).toBe(true);
  expect(hasLesson(b.notes ?? 0, "sling")).toBe(false);
  expect(b.samples.burr).toBe(1);
  expect(b.made).toEqual([]);
  expect(collectPiece(b, "hook")).toBe(true);
  expect(collectPiece(b, "hook")).toBe(false);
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
    const { bench, sample } = patterns[p];
    b.samples[sample] = 1;
    expect(showSample(b, bench, sample)).toBe(true);
    expect(hasLesson(b.notes ?? 0, p)).toBe(true);
    expect(wearPiece(b, p)).toBe(false);
    expect(collectPiece(b, p)).toBe(true);
    expect(wearPiece(b, p)).toBe(true);
    expect(isBook(JSON.parse(JSON.stringify(b)))).toBe(true);
  }
  const b = startingGear();
  b.outfit.weapon = "hammer";
  expect(isBook(b)).toBe(false);
  expect(isBook({ ...startingGear(), samples: { burr: -1 } })).toBe(false);
});

import { expect, test } from "bun:test";

import {
  collectPiece,
  hasLesson,
  hitPower,
  isBook,
  patterns,
  pieces,
  rankOf,
  readBook,
  showSample,
  startingGear,
  wearPiece,
} from "./field.ts";

test("old journals keep their worn and made gear and every sample when the roster grows", () => {
  const old = {
    samples: { burr: 1, moth: 2, hart: 3, bell: 4 },
    made: ["mallet", "hook", "work", "reed", "canvas", "shell"],
    outfit: { weapon: "hook", coat: "shell", boots: "reed" },
  };
  const trial = readBook(JSON.parse(JSON.stringify(old)));
  if (!trial) throw Error("Lost an existing journal");
  expect(old.made).toEqual(trial.made);
  expect(trial.outfit).toMatchObject(old.outfit);
  expect(trial.samples).toEqual({ ...startingGear().samples, ...old.samples });
  expect(rankOf(trial)).toBe(4);
  expect(readBook({ ...old, samples: { ...old.samples, bell: -1 } })).toBeNull();
  expect(readBook({ ...old, made: [] })).toBeNull();
});
test("a garage lesson needs a sample, keeps it and never grants free equipment", () => {
  const b = startingGear();
  expect(wearPiece(b, "hook")).toBe(false);
  expect(showSample(b, "garage", "burr")).toBe(false);
  b.samples.burr++;
  expect(rankOf(b)).toBe(1);
  expect(showSample(b, "garage", "burr")).toBe(true);
  expect(showSample(b, "garage", "burr")).toBe(false);
  expect(hasLesson(b.notes, "mallet")).toBe(true);
  expect(hasLesson(b.notes, "sling")).toBe(false);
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
    expect(hasLesson(b.notes, p)).toBe(true);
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

import { expect, test } from "bun:test";

import { liveNeighbours } from "./live-gate.ts";

/** Frames `n` of them, `gap` milliseconds apart from `at`: whether the neighbours ran live in the last. */
function frames(at: { t: number }, n: number, gap: number, fine = true, behind: boolean | null = false): boolean {
  let live = false;
  for (let k = 0; k < n; k++) {
    at.t += gap;
    live = liveNeighbours(fine, behind, false, at.t);
  }
  return live;
}

test("the neighbours run live only on a device drawing the screen's pixels, once its frames keep the screen's pace, and stop as soon as they do not", () => {
  const at = { t: 1000 };
  // A software renderer, or a picture lowered: never.
  expect(frames(at, 200, 16, false)).toBe(false);
  // A whole run of frames on time, and they run.
  expect(frames(at, 59, 16)).toBe(false);
  expect(frames(at, 2, 16)).toBe(true);
  // One frame in ten running short, and they stop; the card behind counts as short too.
  expect(frames(at, 4, 40)).toBe(true);
  expect(frames(at, 4, 40)).toBe(false);
  // Back on time, they wait the first wait (5 s) before running again, then twice that after the next stop.
  expect(frames(at, 120, 16)).toBe(false);
  expect(frames(at, 300, 16)).toBe(true);
  expect(frames(at, 30, 16, true, true)).toBe(false);
  expect(frames(at, 300, 16)).toBe(false);
  expect(frames(at, 400, 16)).toBe(true);
  // A page drawn without pacing (no screen's pace to keep) is never short for being quick.
  expect(frames(at, 600, 0.5)).toBe(true);
});

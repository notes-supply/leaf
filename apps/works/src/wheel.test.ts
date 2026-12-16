import { expect, test } from "bun:test";

import { wheelSteps } from "./wheel.ts";

test("one mouse notch is one step, including line and page units", () => {
  const wheel = wheelSteps();
  for (const [deltaMode, deltaY] of [
    [0, 100],
    [0, -120],
    [0, 480],
    [1, -3],
    [2, 1],
  ] as const)
    expect(wheel({ deltaMode, deltaY, ctrlKey: false, timeStamp: 0 })).toBe(-Math.sign(deltaY));
});

test("small trackpad movements add up, leaving no debt after a pause or reversal", () => {
  const wheel = wheelSteps();
  const turn = (deltaY: number, timeStamp: number, ctrlKey = false) =>
    wheel({ deltaMode: 0, deltaY, ctrlKey, timeStamp });
  expect([turn(18, 1), turn(20, 2), turn(14, 3)]).toEqual([0, 0, -1]);
  expect([turn(-37, 4), turn(37, 5), turn(37, 500)]).toEqual([0, 0, 0]);
  expect([turn(-5, 800, true), turn(-5, 810, true)]).toEqual([0, 1]);
});

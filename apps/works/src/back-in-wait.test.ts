/**
 * The view's wait at a far rung to come back in (`floor-help.ts`, `BackInWait`): a frame that does not
 * ask to wait (the trap gone back out to the far step) gives it up, so the far rung does not go on as
 * if waiting, and the next way back in has its own clock: it holds, and Leaf is told only past 500 ms
 * of that wait.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { backIn, BackInWait } from "./floor-help.ts";

afterEach(() => Object.assign(backIn, { view: null, coming: false }));

/** A near view's floor none of which is painted yet. */
const LACKS = { all: 99, yards: 0, inHand: 0, chunks: 99 };

describe("the wait to come back in from a far rung", () => {
  test("given up when a frame does not ask for it: the next way back in has its own clock", () => {
    const clock = { now: 0 };
    const told: string[] = [];
    const wait = new BackInWait(
      (text) => told.push(text),
      () => clock.now,
    );
    /** A frame of the drive's zoom: asking to come back in to a view still lacking its floor, or not asking. */
    const frame = (asks: boolean): boolean => {
      let waits = false;
      wait.frame(() => {
        waits = asks && wait.waits(null, LACKS, null);
      });
      return waits;
    };
    expect(frame(true)).toBe(true);
    expect(backIn.coming).toBe(true);
    clock.now = 300;
    expect(frame(true)).toBe(true);
    // The trap goes back out to the far step: the frames ask nothing, and the wait is given up.
    clock.now = 316;
    frame(false);
    expect(backIn.coming).toBe(false);
    // Long after, a new way back in: it waits, from now, and Leaf is told nothing yet.
    clock.now = 5000;
    expect(frame(true)).toBe(true);
    clock.now = 5499;
    expect(frame(true)).toBe(true);
    expect(told).toEqual([]);
    clock.now = 5500;
    expect(frame(true)).toBe(true);
    expect(told.length).toBe(1);
  });
});

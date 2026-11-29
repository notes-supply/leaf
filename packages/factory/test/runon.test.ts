/**
 * A yard run on ends where it would however its ticks are cut up (`stepTo`, `Game.tend`): Leaf runs
 * one in slices of two milliseconds on its own thread, the catch-up worker runs one at once, and a
 * yard's time away may grow on the way. Here the Study finishes a night shift while its owner is
 * away (8 hours, then 12), and the yard runs the four more hours whichever way it is run.
 */
import { describe, expect, test } from "bun:test";

import type { Ctx } from "@sequoia-leaf/core";

import * as F from "../src/index.ts";
import { rng } from "./random.ts";
import { staged } from "./yards.ts";

const HOUR = 36_000;

const ctx = (now: number): Ctx => ({
  now,
  player: { id: "p", guest: false },
  seed: 0,
  room: 0,
  awards: [],
  postcards: {},
});

/** The study yard with a night shift first in its line, its owner gone as it stands, its moment `start`. */
function nightShift(start: number): F.Yard {
  const y = staged("study");
  for (let g = y.line[0]; g !== undefined; g = y.line[0]) F.unstudy(y, g);
  const shift = F.goalNamed("nightshift");
  if (shift === null || !F.study(y, shift)) throw new Error("the night shift cannot be studied");
  y.seen = F.here(y);
  y.at = start;
  return y;
}

describe("a yard run on", () => {
  test("ends at the same tick and as the same yard at once and in slices, though its time away grows on the way", () => {
    const start = 1_800_000_000_000;
    const now = start + 20 * HOUR * F.TICK_MS;
    const atOnce = nightShift(start);
    expect(atOnce.open.away).toBe(8 * HOUR);
    F.FACTORY.tend?.(atOnce, ctx(now), () => true);
    // The night shift was studied on the way, and the yard ran its four more hours.
    expect(atOnce.open.away).toBe(12 * HOUR);
    expect(atOnce.tick).toBe(atOnce.seen.tick + 12 * HOUR);
    for (const seed of [1, 2, 3]) {
      const sliced = nightShift(start);
      const r = rng(seed);
      for (let further = true; further;) {
        let budget = 1 + Math.floor(r() * 3000);
        further = F.FACTORY.tend?.(sliced, ctx(now), () => budget-- > 0) ?? false;
      }
      expect([sliced.tick, F.encode(sliced)]).toEqual([atOnce.tick, F.encode(atOnce)]);
    }
    // Brought to the moment afterwards, as Leaf opens it: nothing is left to run.
    const ticks = atOnce.tick;
    F.FACTORY.advance(atOnce, ctx(now));
    expect(atOnce.tick).toBe(ticks);
  });

  test("by `stepTo` too, at once or a tick at a time", () => {
    const start = 1_800_000_000_000;
    const atOnce = nightShift(start);
    const target = atOnce.tick + 20 * HOUR;
    F.stepTo(atOnce, target);
    const byTicks = nightShift(start);
    while (byTicks.tick < target && byTicks.tick < F.stillAt(byTicks)) F.stepTo(byTicks, byTicks.tick + 1);
    expect(atOnce.tick).toBe(atOnce.seen.tick + 12 * HOUR);
    expect([byTicks.tick, byTicks.at, F.encode(byTicks)]).toEqual([atOnce.tick, atOnce.at, F.encode(atOnce)]);
  });
});

/**
 * The neighbour's yard you are in runs whatever the frame's time (`runInView`): the gate (`live-gate.ts`) holds
 * back only the others in view. Short of time it falls behind, and catches up as frames have time again.
 */
import { describe, expect, test } from "bun:test";

import { TICK_MS, type Yard } from "@sequoia-leaf/factory";
import { together } from "@sequoia-leaf/factory/test/four-yards.ts";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";

import type { Box } from "../ground-source.ts";
import type { StillDrawn } from "./drawn.ts";
import { CATCH_MOST, runInView, yardIn } from "./run.ts";

/** A staged yard whose owner was there just now: it runs. */
function aYard(): Yard {
  const y = staged("mid");
  y.seen = { ...y.seen, tick: y.tick };
  return y;
}

/** A yard drawn with its land's corner `x` pixels east of the page's corner. */
const drawnAt = (yard: Yard, x = 0): StillDrawn => ({
  yard,
  at: { x, y: 0 },
  t: 0,
  lead: 0,
  runs: false,
  art: null,
  tag: `1.${x}`,
});

/** A view of 800 by 600 pixels whose middle is on the depot of the yard drawn at `d`. */
const onDepotOf = (d: StillDrawn): Box => {
  const [dx, dy] = d.yard.land.depot;
  return { x: d.at.x + dx * 16 + 8 - 400, y: d.at.y + dy * 16 + 8 - 300, w: 800, h: 600 };
};

/** The page's clock standing at `ms` all through a frame: no frame runs out of its time. */
const standing = (ms: number) => (): number => ms;

/** A clock that moves on `step` milliseconds at each look: a frame of `RUN_MS` (1 ms) has room for few ticks. */
const looking = (step: number) => {
  const at = { ms: 0 };
  return (): number => (at.ms += step);
};

describe("a neighbour's outpost", () => {
  test("runs as its holder's whole state does: its home's machines work too", () => {
    const home = together();
    home.seen = { ...home.seen, tick: home.tick };
    const outpost = home.outposts[0];
    if (outpost === undefined) throw new Error("no outpost");
    const d = drawnAt(outpost);
    const [from, prog] = [home.tick, [...home.prog].join()];
    for (let now = 0; now <= 2000; now += 100) runInView([d], onDepotOf(d), true, now, standing(now));
    expect(home.tick).toBeGreaterThan(from);
    expect(outpost.tick).toBe(home.tick);
    expect([...home.prog].join()).not.toBe(prog);
  });
});

describe("the neighbour's yard you are in", () => {
  test("is the one whose land holds the view's middle", () => {
    const [a, b] = [drawnAt(aYard()), drawnAt(aYard(), 100_000)];
    expect(yardIn([a, b], onDepotOf(b))).toBe(b);
    expect(yardIn([a, b], { x: -50_000, y: 0, w: 800, h: 600 })).toBe(null);
  });

  test("runs while the frame has no time for the neighbours, and the others in view stand", () => {
    const a = drawnAt(aYard());
    const view = onDepotOf(a);
    // Another yard just past the view's east edge.
    const b = drawnAt(aYard(), view.x + view.w + 100);
    const [fromA, fromB] = [a.yard.tick, b.yard.tick];
    for (let now = 0; now <= 3000; now += 100) runInView([a, b], view, false, now, standing(now));
    expect([a.runs, a.yard.tick - fromA]).toEqual([true, 30]);
    expect([b.runs, b.yard.tick - fromB]).toEqual([false, 0]);
    // The frame has the time: the others run too.
    for (let now = 3100; now <= 4000; now += 100) runInView([a, b], view, true, now, standing(now));
    expect([a.yard.tick - fromA, b.runs, b.yard.tick - fromB]).toEqual([40, true, 9]);
  });

  test("short of time falls behind rather than standing, and catches up as frames have time again", () => {
    const a = drawnAt(aYard());
    const view = onDepotOf(a);
    const from = a.yard.tick;
    // Two seconds of frames that have room for one tick each, twenty ticks wanted: behind, but running.
    const short = looking(0.75);
    runInView([a], view, false, 0, short);
    for (let now = 0; now <= 2000; now += 200) runInView([a], view, false, now, short);
    const behind = a.yard.tick - from;
    expect(behind).toBeGreaterThan(0);
    expect(behind).toBeLessThan(20);
    expect(a.runs).toBe(true);
    // Frames with time again: it makes up what it was behind.
    runInView([a], view, false, 2100, standing(2100));
    expect(a.yard.tick - from).toBe(21);
  });

  test("further behind than it may catch up (a minute), it goes on from where it stands", () => {
    const a = drawnAt(aYard());
    const view = onDepotOf(a);
    const from = a.yard.tick;
    runInView([a], view, false, 0, standing(0));
    // A frame every second for 90 s, each with room for one tick: far more behind than CATCH_MOST.
    const short = looking(0.75);
    for (let now = 1000; now <= 90_000; now += 1000) runInView([a], view, false, now, short);
    const stood = a.yard.tick;
    runInView([a], view, false, 90_100, standing(90_100));
    expect(a.yard.tick - stood).toBeLessThanOrEqual(CATCH_MOST + 1);
    expect(a.yard.tick - from).toBeLessThan(900);
  });

  test("with the view on no neighbour's yard (your own), nothing runs while the frame has no time for them", () => {
    const a = drawnAt(aYard(), 2400);
    const from = a.yard.tick;
    const view = { x: -400, y: -300, w: 800, h: 600 };
    for (let now = 0; now <= 2000; now += 100) runInView([a], view, false, now, standing(now));
    expect([a.runs, a.yard.tick - from]).toEqual([false, 0]);
  });

  test("a page put away goes on from where it stood: no minute of ticks run at once", () => {
    const a = drawnAt(aYard());
    const view = onDepotOf(a);
    runInView([a], view, false, 0, standing(0));
    runInView([a], view, false, 100, standing(100));
    const stood = a.yard.tick;
    runInView([a], view, false, 30_000, standing(30_000));
    runInView([a], view, false, 30_100, standing(30_100));
    expect(a.yard.tick - stood).toBe(1);
    // And its frames' lead stays within its tick.
    expect(a.lead).toBeLessThanOrEqual(1);
    expect(TICK_MS).toBe(100);
  });
});

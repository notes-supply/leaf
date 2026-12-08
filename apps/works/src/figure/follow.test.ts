/**
 * The view going with a figure (`follow.ts`), held to what must always be so, over many random runs of
 * holds, frames at mixed lengths, turns, steps of zoom and rebases:
 *
 * - rebasing to the middle the view already has moves nothing;
 * - no frame moves the middle further than the pace and what is left to gather allow, and what is left
 *   to gather closes without overshoot;
 * - a driven trap is within the middle third of the clear part whenever nothing is left to gather;
 * - with nothing moving, the middle settles and stays.
 *
 * And the two faults found in review, each as it was met.
 */
import { describe, expect, test } from "bun:test";

import type { Place } from "@sequoia-leaf/factory";

import { DRIVE, VIEW } from "./feel.ts";
import { Follow, within } from "./follow.ts";

/** The part of the view the interface leaves clear, in the yard's pixels. */
const CLEAR = { w: 600, h: 400 };
/** The fastest a trap goes, in pixels a second: a road's pace. */
const PACE = DRIVE.road;
/** The most the view's middle may be from a driven trap each way: a third of half the clear part. */
const BOUND = { x: (CLEAR.w / 2) * VIEW.ahead.most, y: (CLEAR.h / 2) * VIEW.ahead.most };
const EPS = 1e-6;

/** A seeded stream of numbers between 0 and 1 (mulberry32), so every run is the same. */
function stream(seed: number): () => number {
  const s = { a: seed >>> 0 };
  return () => {
    s.a = (s.a + 0x6d2b79f5) >>> 0;
    let k = s.a;
    k = Math.imul(k ^ (k >>> 15), k | 1);
    k ^= k + Math.imul(k ^ (k >>> 7), k | 61);
    return ((k ^ (k >>> 14)) >>> 0) / 4294967296;
  };
}

const gone = (a: Place, b: Place): number => Math.hypot(a.x - b.x, a.y - b.y);

/** A trap driven about: where it is, which way it heads, how fast, and its look ahead (as `Abroad.view` makes it). */
interface Trap {
  at: Place;
  head: number;
  pace: number;
}
const lookOf = (t: Trap): Place =>
  within(
    { x: Math.cos(t.head) * t.pace * 0.35, y: Math.sin(t.head) * t.pace * 0.35 },
    { w: CLEAR.w / 2, h: CLEAR.h / 2 },
  );

/** A frame of the trap: it turns a little, may speed up or slow, and moves; the view is told where it goes and where the trap is. */
function frame(f: Follow, t: Trap, dt: number, next: () => number): { mid: Place | null; target: Place } {
  t.head += (next() - 0.5) * 6 * dt;
  t.pace = Math.max(0, Math.min(PACE, t.pace + (next() - 0.45) * 2400 * dt));
  t.at = { x: t.at.x + Math.cos(t.head) * t.pace * dt, y: t.at.y + Math.sin(t.head) * t.pace * dt };
  const look = lookOf(t);
  const target = { x: t.at.x + look.x, y: t.at.y + look.y };
  return { mid: f.track(target.x, target.y, dt, t.pace > 0, CLEAR, t.at), target };
}

/** The middle as it stands, asked with no time passing (a frame of no time changes nothing). */
const middleOf = (f: Follow, t: Trap): Place | null => {
  const look = lookOf(t);
  return f.track(t.at.x + look.x, t.at.y + look.y, 0, t.pace > 0, CLEAR, t.at);
};

describe("the view going with a driven trap, over many random runs", () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    test(`run ${seed}: a rebase to the middle it has moves nothing; frames move it no faster than the pace and its closing; the trap is in the middle third with nothing to gather`, () => {
      const next = stream(seed);
      const f = new Follow();
      const trap: Trap = { at: { x: 0, y: 0 }, head: 0, pace: 0 };
      f.track(0, 0, 1 / 60, false, CLEAR, trap.at);
      for (let k = 0; k < 2000; k++) {
        const r = next();
        const before = middleOf(f, trap);
        if (before === null) {
          f.hold({ x: trap.at.x, y: trap.at.y });
          continue;
        }
        if (r < 0.03) {
          // A hold from elsewhere: the view let go and taken hold of from up to half a screen away.
          f.letGo();
          f.hold({ x: before.x + (next() - 0.5) * 300, y: before.y + (next() - 0.5) * 200 });
        } else if (r < 0.06) {
          // A step of zoom about the trap: the middle as far from it, scaled; nothing moves on the screen.
          const s = next() < 0.5 ? 0.75 : 4 / 3;
          f.rebase({ x: trap.at.x + (before.x - trap.at.x) * s, y: trap.at.y + (before.y - trap.at.y) * s }, true);
        } else if (r < 0.1) {
          // A rebase to the middle it has: nothing moves.
          f.rebase(before, true);
          const after = middleOf(f, trap);
          expect(after === null ? Infinity : gone(after, before)).toBeLessThan(EPS);
        } else {
          const dt = (4 + next() * 46) / 1000;
          const was = { at: trap.at, look: lookOf(trap) };
          const gathering = f.gathering;
          const { mid, target } = frame(f, trap, dt, next);
          if (mid === null) continue;
          // No faster than the pace, plus whatever was left to gather closing, plus half a pixel where it ends.
          const moved = gone(target, { x: was.at.x + was.look.x, y: was.at.y + was.look.y });
          const most = moved + (gathering ? Math.hypot(CLEAR.w, CLEAR.h) : 0) + VIEW.behindMost + 0.5;
          expect(gone(mid, before)).toBeLessThanOrEqual(most + EPS);
          if (!f.gathering) {
            expect(Math.abs(mid.x - trap.at.x)).toBeLessThanOrEqual(BOUND.x + EPS);
            expect(Math.abs(mid.y - trap.at.y)).toBeLessThanOrEqual(BOUND.y + EPS);
          }
        }
      }
    });
  }

  test("what a hold from elsewhere leaves closes without overshoot: each way it only shrinks, and never crosses", () => {
    const next = stream(11);
    for (const from of [
      { x: 280, y: -150 },
      { x: -40, y: 190 },
      { x: 3, y: -2 },
    ]) {
      const f = new Follow();
      // A trap standing still: the view has no lag, so what is left is the middle less where it goes.
      const at = { x: 50, y: 70 };
      f.track(at.x, at.y, 1 / 60, false, CLEAR, at);
      f.letGo();
      f.home({ x: at.x + from.x, y: at.y + from.y });
      let had = from;
      for (let k = 0; k < 600 && f.gathering; k++) {
        const mid = f.track(at.x, at.y, (4 + next() * 46) / 1000, false, CLEAR, at);
        if (mid === null) throw new Error("the view let go");
        const left = { x: mid.x - at.x, y: mid.y - at.y };
        expect(Math.abs(left.x)).toBeLessThanOrEqual(Math.abs(had.x) + EPS);
        expect(Math.abs(left.y)).toBeLessThanOrEqual(Math.abs(had.y) + EPS);
        expect(Math.sign(left.x) * Math.sign(had.x)).not.toBe(-1);
        expect(Math.sign(left.y) * Math.sign(had.y)).not.toBe(-1);
        had = left;
      }
      expect(f.gathering).toBe(false);
    }
  });

  test("with nothing moving, the middle settles and stays", () => {
    const f = new Follow();
    const trap: Trap = { at: { x: 0, y: 0 }, head: 0, pace: 0 };
    f.track(0, 0, 1 / 60, true, CLEAR, trap.at);
    for (let k = 0; k < 60; k++) f.track(300 + k * 14, 0, 1 / 60, true, CLEAR, { x: k * 14, y: 0 });
    const still = { x: 59 * 14, y: 0 };
    for (let k = 0; k < 600; k++) f.track(still.x, still.y, 1 / 60, false, CLEAR, still);
    const settled = f.track(still.x, still.y, 1 / 60, false, CLEAR, still);
    for (let k = 0; k < 120; k++) expect(f.track(still.x, still.y, 1 / 60, false, CLEAR, still)).toEqual(settled);
  });
});

describe("the faults found in review", () => {
  test("holding at 200 with the figure at 0 and rebasing to the same middle reports 200 still, no time passed", () => {
    const f = new Follow();
    f.track(0, 0, 1 / 60, false, CLEAR);
    f.letGo();
    f.hold({ x: 200, y: 0 });
    expect(f.track(0, 0, 0, false, CLEAR)).toEqual({ x: 200, y: 0 });
    f.rebase({ x: 200, y: 0 }, true);
    expect(f.track(0, 0, 0, false, CLEAR)).toEqual({ x: 200, y: 0 });
  });

  test("taking hold while already on the figure leaves nothing to close: driving and turning after, the trap stays within the middle third", () => {
    const f = new Follow();
    f.track(0, 0, 1 / 60, false, CLEAR);
    f.letGo();
    // Space while standing, the view already on you.
    f.hold({ x: 0, y: 0 });
    let worst = 0;
    for (let k = 1; k <= 240; k++) {
      const t = k / 60;
      const trap = k <= 120 ? { x: PACE * t, y: 0 } : { x: PACE * 2, y: PACE * (t - 2) };
      const lead = k <= 120 ? { x: 400, y: 0 } : { x: 0, y: 400 };
      const mid = f.track(trap.x + lead.x, trap.y + lead.y, 1 / 60, true, CLEAR, trap);
      if (mid === null) throw new Error("the view let go");
      worst = Math.max(worst, Math.abs(mid.x - trap.x) / (CLEAR.w / 2), Math.abs(mid.y - trap.y) / (CLEAR.h / 2));
    }
    expect(worst).toBeLessThanOrEqual(VIEW.ahead.most + 1e-9);
  });
});

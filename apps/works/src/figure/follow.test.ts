/**
 * The view going with a driven trap (`follow.ts`): kept within the middle third of the clear part
 * whatever it was left with, and a hold taken away from the figure closes gently, never jumping.
 */
import { describe, expect, test } from "bun:test";

import { VIEW } from "./feel.ts";
import { Follow } from "./follow.ts";

/** The part of the view the interface leaves clear, in the yard's pixels. */
const CLEAR = { w: 600, h: 400 };

/**
 * A trap driven east at a road's pace for two seconds and then south, the view's point a look ahead
 * well past any bound, a frame at a time: how far the view's middle came from the trap at most, as a
 * share of half the clear part that way.
 */
function drive(f: Follow): number {
  let worst = 0;
  for (let k = 1; k <= 240; k++) {
    const t = k / 60;
    const trap = k <= 120 ? { x: 832 * t, y: 0 } : { x: 832 * 2, y: 832 * (t - 2) };
    const lead = k <= 120 ? { x: 400, y: 0 } : { x: 0, y: 400 };
    const mid = f.track(trap.x + lead.x, trap.y + lead.y, 1 / 60, true, CLEAR, trap);
    if (mid === null) return Infinity;
    worst = Math.max(worst, Math.abs(mid.x - trap.x) / (CLEAR.w / 2), Math.abs(mid.y - trap.y) / (CLEAR.h / 2));
  }
  return worst;
}

describe("the view going with a driven trap", () => {
  test("taking hold while already on the figure leaves nothing to close: driving and turning after, the trap stays within the middle third", () => {
    const f = new Follow();
    f.track(0, 0, 1 / 60, false, CLEAR);
    f.letGo();
    // Space while standing, the view already on you.
    f.hold({ x: 0, y: 0 });
    expect(drive(f)).toBeLessThanOrEqual(VIEW.ahead.most + 1e-9);
  });

  test("taking hold away from the figure closes on it gently, never in a jump, and then keeps the trap within the middle third", () => {
    const f = new Follow();
    f.track(0, 0, 1 / 60, false, CLEAR);
    f.letGo();
    f.hold({ x: 500, y: 300 });
    // The first frame after the hold is where the view was: nothing jumps.
    const first = f.track(400, 0, 1 / 60, true, CLEAR, { x: 0, y: 0 });
    expect(first?.x).toBeGreaterThan(450);
    for (let k = 0; k < 240; k++) f.track(400, 0, 1 / 60, true, CLEAR, { x: 0, y: 0 });
    expect(drive(f)).toBeLessThanOrEqual(VIEW.ahead.most + 1e-9);
  });
});

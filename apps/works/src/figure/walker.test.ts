/**
 * The new walk (`walker.ts`), over plain solids drawn here: one pace from the moment a key goes down;
 * the same distance for the same keys at any frame rate; standing on whole pixels; a tapped way walked
 * at the pace without a pause; and a touch that never stops it.
 */
import { describe, expect, test } from "bun:test";

import { type Solid, unsound } from "@sequoia-leaf/factory";
import { IN_THE_WAY } from "@sequoia-leaf/land";

import { STRIDE } from "./feel.ts";
import { Walker } from "./walker.ts";

const NONE = { step: () => {}, pullUp: () => {}, bump: () => {}, aside: () => {} };
const OPEN: Solid = { version: () => 0, at: () => null };
/** A wall a tile thick from x = 64 to 80, but for a gap from y = 160 to 192. */
const WALL: Solid = {
  version: () => 0,
  at: (x, y) => (x >= 64 && x < 80 && (y < 160 || y >= 192) ? IN_THE_WAY : null),
};
/** A trunk's foot, 4 by 3 pixels, at x = 98 to 102, y = 97 to 100. */
const POST: Solid = { version: () => 0, at: (x, y) => (x >= 98 && x < 102 && y >= 97 && y < 100 ? IN_THE_WAY : null) };

/** Frames' lengths for so many seconds: steady at a rate, or jittering between 8 and 33 ms from a seed. */
function frames(rate: number | "jitter", seconds: number): number[] {
  const out: number[] = [];
  let s = 11;
  for (let t = 0; t < seconds - 1e-9;) {
    s = (s * 16807) % 2147483647;
    const dt = rate === "jitter" ? (8 + ((s % 1000) / 1000) * 25) / 1000 : 1 / rate;
    out.push(dt);
    t += dt;
  }
  return out;
}

/** Holds a key from `from` to `to` seconds, each change told with its moment, over frames; gives back the walker and its speed each frame. */
function hold(
  w: Walker,
  solid: Solid,
  key: [number, number],
  from: number,
  to: number,
  dts: readonly number[],
): number[] {
  const speeds: number[] = [];
  let t = 0;
  for (const dt of dts) {
    const end = t + dt;
    if (t <= from && end > from) w.steer(key[0], key[1], end - from);
    if (t < to && end >= to) w.steer(0, 0, end - to);
    w.step(dt, solid);
    speeds.push(w.speed);
    t = end;
  }
  return speeds;
}

describe("walking by the new model", () => {
  test("steered by the keys it is not standing, though it walks no way, nor while it slows to its stop after them; stopped, it stands", () => {
    const w = new Walker(0, 0, NONE);
    const seen: { going: boolean; standing: boolean }[] = [];
    const dts = frames(60, 3);
    dts.forEach((dt, n) => {
      if (n === 0) w.steer(1, 0);
      if (n === 60) w.steer(0, 0);
      w.step(dt, OPEN);
      if (n === 30 || n === 61) seen.push({ going: w.going, standing: w.standing });
    });
    // Walking by the keys, and just let go: no way walked, but not standing.
    expect(seen).toEqual([
      { going: false, standing: false },
      { going: false, standing: false },
    ]);
    expect([w.moving, w.standing]).toEqual([false, true]);
  });

  test("one pace, the moment a key goes down, and held as long as the key: no run comes by a timer", () => {
    const w = new Walker(0, 0, NONE);
    const speeds = hold(w, OPEN, [1, 0], 0, 3, frames(60, 3));
    const held = speeds.slice(8);
    expect(Math.min(...held)).toBeCloseTo(STRIDE.pace, 3);
    expect(Math.max(...speeds)).toBeLessThanOrEqual(STRIDE.pace + 1e-9);
  });

  test("the same keys held for the same time go the same distance at 30, 60 and 144 frames a second, on jittering frames and on a frame that stalled", () => {
    const ends: number[] = [];
    const stalled = [...frames(60, 1), 0.2, ...frames(60, 1.8)];
    for (const dts of [frames(30, 3), frames(60, 3), frames(144, 3), frames("jitter", 3), stalled]) {
      const w = new Walker(0.5, 0, NONE);
      hold(w, OPEN, [1, 0], 0.137, 2.137, dts);
      ends.push(w.x);
      expect(w.moving).toBe(false);
    }
    expect(Math.max(...ends) - Math.min(...ends)).toBeLessThan(0.5);
    expect(ends[0]).toBeGreaterThan(STRIDE.pace * 2 - 2);
  });

  test("let go, it stops softly on the whole pixel ahead and stands on the art's grid", () => {
    for (const key of [
      [1, 0],
      [-1, 1],
      [0, -1],
    ] as [number, number][]) {
      const w = new Walker(0.3, 0.6, NONE);
      hold(w, OPEN, key, 0, 0.71, frames(144, 1.2));
      expect(Number.isInteger(w.x) && Number.isInteger(w.y)).toBe(true);
      expect([w.drawX, w.drawY]).toEqual([w.x, w.y]);
    }
  });

  test("let go sliding along a wall, it stops on a whole pixel its feet stand on, never set aside, and a way asked then is walked", () => {
    // Feet reach 3 pixels either side: against this wall they stand up to x = 100.96, not on the whole pixel 101.
    const wall: Solid = { version: () => 0, at: (x) => (x >= 103.97 ? IN_THE_WAY : null) };
    const put = { aside: 0 };
    const w = new Walker(96, 100, { ...NONE, aside: () => void put.aside++ });
    const seen = { unsound: 0 };
    // Down and to the right into the wall, sliding down it, let go after 0.4 s.
    hold(w, wall, [1, 1], 0, 0.4, frames(60, 0.4));
    const after = frames(60, 0.6);
    for (const dt of after) {
      w.steer(0, 0, dt);
      w.step(dt, wall);
      if (unsound(wall, w.x, w.y) !== null) seen.unsound++;
    }
    expect([seen.unsound, put.aside, Number.isInteger(w.x) && Number.isInteger(w.y)]).toEqual([0, 0, true]);
    expect(w.goTo(wall, 40, w.y)).toBe(true);
    hold(w, wall, [0, 0], 0, 0, frames(60, 1));
    expect(w.x).toBeLessThan(80);
  });

  test("a tapped way through a gap in a wall is walked at the pace from start to end, never stopping, easing only into its last half tile", () => {
    const w = new Walker(40, 100, NONE);
    expect(w.goTo(WALL, 120, 120)).toBe(true);
    const speeds: number[] = [];
    const left: number[] = [];
    for (let t = 0; t < 4 && w.going; t += 1 / 60) {
      w.step(1 / 60, WALL);
      speeds.push(w.speed);
      left.push(Math.hypot(120 - w.x, 120 - w.y));
    }
    expect(w.going).toBe(false);
    expect([w.x, w.y]).toEqual([120, 120]);
    const walking = speeds.filter((_, k) => k > 4 && (left[k] ?? 0) > STRIDE.ease + 2);
    expect(Math.min(...walking)).toBeGreaterThan(STRIDE.pace * 0.85);
  });

  test("into a wall at a slant it slides along at the pace's share along it", () => {
    const w = new Walker(56, 40, NONE);
    const speeds = hold(w, WALL, [1, 1], 0, 2, frames(60, 1));
    expect(w.x).toBeLessThan(64);
    expect(Math.min(...speeds.slice(30))).toBeGreaterThan(STRIDE.pace * Math.SQRT1_2 * 0.95);
  });

  test("head on into a trunk's foot a pixel and a half off its middle, it rounds it and goes on", () => {
    const w = new Walker(60, 100, NONE);
    const speeds = hold(w, POST, [1, 0], 0, 2, frames(60, 1.5));
    expect(w.x).toBeGreaterThan(140);
    expect(speeds.filter((v) => v < STRIDE.pace / 10).length).toBeLessThan(3);
  });
});

/**
 * A finger as the walking keys (`finger.ts`): a tap stays a tap; a drag holds a way while the finger
 * is down, the key's own way when drawn due east; a hand's tremor changes nothing; the point it trails
 * makes a turn back a short move of the thumb; and a finger and a key walk you the same.
 */
import { describe, expect, test } from "bun:test";

import { Drive, motor } from "@sequoia-leaf/country/city/buggy.ts";
import { FINGER } from "@sequoia-leaf/country/figure/feel.ts";
import { Walker } from "@sequoia-leaf/country/figure/walker.ts";
import type { Solid } from "@sequoia-leaf/factory";
import { type VehicleId, vehicles } from "@sequoia-leaf/factory/field.ts";

import { Finger } from "./finger.ts";

const OPEN: Solid = { version: () => 0, at: () => null };
const NONE = { step: () => {}, pullUp: () => {}, bump: () => {}, aside: () => {} };

/** A finger put down at (100, 300) and drawn to `to` (from there) in twelve moves. */
function drawn(to: { x: number; y: number }): Finger {
  const f = new Finger(100, 300);
  for (let k = 1; k <= 12; k++) f.move(100 + (to.x * k) / 12, 300 + (to.y * k) / 12);
  return f;
}

const road = { tyre: () => true, surface: () => 2 };
const vehicle = (model: VehicleId) => motor({ x: 0, y: 0, angle: 0, model, paint: "Marigold" });

function flicked(model: VehicleId, far: number, way: number): { gone: number; turned: number } {
  const drive = new Drive(),
    t = vehicle(model);
  const f = new Finger(0, 0, 0);
  const moves = Array.from({ length: 8 }, (_, k) => ({
    x: Math.cos(way) * far * ((k + 1) / 8),
    y: Math.sin(way) * far * ((k + 1) / 8),
    t: 7.5 * (k + 1),
  }));
  let [next, down] = [0, true];
  for (let frame = 1; frame <= 120; frame++) {
    const now = (frame * 1000) / 60;
    for (let m = moves[next]; m !== undefined && m.t <= now; m = moves[++next]) f.move(m.x, m.y, m.t);
    if (now >= 60) down = false;
    const held = down ? f.held : { dx: 0, dy: 0 };
    drive.aim(held.dx, held.dy);
    drive.step(t, road, 1 / 60);
  }
  return { gone: Math.hypot(t.x, t.y), turned: Math.abs(t.angle) };
}

describe("a finger that steers", () => {
  test("lifted within a tap's length of where it went down, it is a tap and holds no way", () => {
    const f = new Finger(10, 10);
    f.move(10 + FINGER.tap, 10);
    expect(f.moved).toBe(false);
    expect(f.held).toEqual({ dx: 0, dy: 0 });
  });

  test("drawn due east it holds the key east, and holds it while it is kept still", () => {
    const f = drawn({ x: 40, y: 0 });
    expect(f.moved).toBe(true);
    expect(f.held).toEqual({ dx: 1, dy: 0 });
  });

  test("a hand's tremor of three pixels about the way held, a thumb's reach out, changes nothing", () => {
    const f = drawn({ x: FINGER.reach, y: 0 });
    const held = f.held;
    for (const [x, y] of [
      [133, 302],
      [129, 297],
      [130, 303],
      [132, 297],
    ] as const)
      f.move(x, y);
    expect(f.held).toBe(held);
  });

  test("drawn far, the point it steers from comes after it, so the thumb goes back a reach and a tap's length to turn back", () => {
    const f = drawn({ x: 200, y: 0 });
    expect(f.seen.from.x).toBeCloseTo(300 - FINGER.reach, 6);
    f.move(300 - FINGER.reach - FINGER.tap - 1, 300);
    expect(f.held).toEqual({ dx: -1, dy: 0 });
  });

  test("back within a tap's length of that point it lets go, as a key let go; drawn out again it holds the new way", () => {
    const f = drawn({ x: 30, y: 0 });
    f.move(104, 300);
    expect(f.held).toEqual({ dx: 0, dy: 0 });
    f.move(100, 330);
    expect(f.held).toEqual({ dx: 0, dy: 1 });
  });

  test("a finger drawn due east walks you exactly as the key east does", () => {
    const f = drawn({ x: 32, y: 0 });
    const [byKey, byFinger] = [new Walker(0, 0, NONE), new Walker(0, 0, NONE)];
    for (let k = 0; k < 180; k++) {
      byKey.steer(1, 0);
      byFinger.steer(f.held.dx, f.held.dy);
      for (const m of [byKey, byFinger]) m.step(1 / 60, OPEN);
    }
    expect(byFinger.x).toBe(byKey.x);
    expect(byFinger.y).toBe(byKey.y);
    expect(byKey.x).toBeGreaterThan(300);
  });

  test("a thumb that rested a second and is then told 32 pixels on in one event steers that way", () => {
    const f = new Finger(0, 0, 0);
    f.move(32, 0, 1000);
    expect([f.moved, f.held]).toEqual([true, { dx: 1, dy: 0 }]);
  });

  test("a thumb that rested a second and then pushed 32 pixels over 200 ms steers, told once at the end or a move every 8 ms", () => {
    const once = new Finger(0, 0, 0);
    once.move(32, 0, 1200);
    expect(once.held).toEqual({ dx: 1, dy: 0 });
    const often = new Finger(0, 0, 0);
    for (let k = 1; k <= 25; k++) often.move((32 * k) / 25, 0, 1000 + k * 8);
    expect(often.held).toEqual({ dx: 1, dy: 0 });
  });

  test("a thumb that rested, pushed and then holds still for two seconds keeps steering, told nothing more or told it stands", () => {
    const quiet = new Finger(0, 0, 0);
    quiet.move(32, 0, 1000);
    expect(quiet.held).toEqual({ dx: 1, dy: 0 });
    const told = new Finger(0, 0, 0);
    told.move(32, 0, 1000);
    for (let t = 1100; t <= 3000; t += 100) told.move(32, 0, t);
    expect(told.held).toEqual({ dx: 1, dy: 0 });
  });

  test("a thumb resting and creeping two pixels a second for ten seconds is never a drag; a push from where it rests is", () => {
    const f = new Finger(100, 300, 0);
    for (let t = 16; t <= 10_000; t += 16) f.move(100 + t * 0.002, 300, t);
    expect([f.moved, f.held]).toEqual([false, { dx: 0, dy: 0 }]);
    // Twenty pixels past where it crept to, in a tenth of a second: a drag.
    for (let k = 1; k <= 12; k++) f.move(120 + (20 * k) / 12, 300, 10_000 + k * 8);
    expect(f.held).toEqual({ dx: 1, dy: 0 });
  });

  for (const model of vehicles) {
    test(model + " held east drives straight, like pressing the accelerator", () => {
      const byKey = vehicle(model),
        byFinger = vehicle(model);
      const keys = new Drive(),
        finger = new Drive(),
        f = drawn({ x: 32, y: 0 });
      keys.keys(0, -1);
      finger.aim(f.held.dx, f.held.dy);
      for (let k = 0; k < 180; k++) {
        keys.step(byKey, road, 1 / 60);
        finger.step(byFinger, road, 1 / 60);
      }
      expect(byFinger).toEqual(byKey);
      expect(byKey.x).toBeGreaterThan(700);
    });
    test(model + " stays within a step after a short flick at rest", () => {
      for (const far of [12, 20, 40])
        for (const way of [0, Math.PI / 2, Math.PI]) {
          const moved = flicked(model, far, way);
          expect(moved.gone).toBeLessThan(3);
          expect(moved.turned).toBeLessThan(Math.PI / 8);
        }
    });
  }
});

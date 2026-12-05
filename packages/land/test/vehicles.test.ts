import { describe, expect, test } from "bun:test";

import {
  driven,
  freshPace,
  headOf,
  mayHaveDriven,
  nearRoad,
  paceAfter,
  PX,
  ROLL_FROM,
  VEHICLE_KINDS,
} from "../src/index.ts";

const kind = VEHICLE_KINDS[0];
if (kind === undefined) throw new Error("no kind of vehicle");
/** A road along a row: the tiles of row 0 are road, and nothing else is. */
const road = (_: number, y: number): boolean => y >= 0 && y < PX;

describe("how a vehicle moves", () => {
  test("on a road it gathers speed to its pace there; off it, it coasts down to its slower pace, not in an instant", () => {
    const along = driven(kind, road, 0, 0, 8, kind.road * 1.5, 8);
    expect(along.speed).toBe(kind.road);
    // Gathering speed from a roll takes longer than going all the way at its pace, and no longer than that and the time to gather it.
    expect(along.seconds).toBeGreaterThan(1.5);
    expect(along.seconds).toBeLessThan(1.5 + kind.road / kind.gain);
    const off = driven(kind, road, kind.road, 0, 40, 6 * PX, 40);
    expect(off.speed).toBeLessThan(kind.road);
    expect(off.speed).toBeGreaterThan(kind.off);
    const further = driven(kind, road, kind.road, 0, 40, 60 * PX, 40);
    expect(further.speed).toBe(kind.off);
    // The same motion a frame at a time, as a page drives it, covers no more ground in the time.
    let [v, x, t] = [kind.off * ROLL_FROM, 0, 0];
    while (x < kind.road * 1.5) {
      const next = paceAfter(kind, v, kind.road, 1 / 60);
      x += ((v + next) / 2) * (1 / 60);
      v = next;
      t += 1 / 60;
    }
    expect(t).toBeGreaterThan(along.seconds * 0.98);
    expect(driven(kind, road, 0, 0, 8, kind.road * 3, 8).seconds).toBe(Number.POSITIVE_INFINITY);
  });

  test("the world lets a stretch stand only if the vehicle could have covered it in the time, from the speed it had; one unheard of has been slowing", () => {
    const pace = freshPace(0);
    const car = { x: 0, y: 8, speed: 0, heard: 0 };
    // A tick's going a tick, at what its kind does: never refused, and the world's speed for it comes up to its pace.
    let v = kind.off * ROLL_FROM;
    for (let tick = 1; tick <= 40; tick++) {
      const next = paceAfter(kind, v, kind.road, 0.1);
      const x = car.x + ((v + next) / 2) * 0.1;
      v = next;
      const speed = mayHaveDriven(kind, road, pace, car, x, 8, tick * 100);
      expect(speed).not.toBeNull();
      Object.assign(car, { x, speed: speed ?? 0, heard: tick * 100 });
    }
    expect(car.speed).toBe(kind.road);
    // Twice as far in a tick, again and again: what was in hand is soon spent, and it is refused.
    let refused = false;
    for (let tick = 41; tick <= 70 && !refused; tick++) {
      const x = car.x + kind.road * 0.2;
      const speed = mayHaveDriven(kind, road, pace, car, x, 8, tick * 100);
      refused = speed === null;
      Object.assign(car, { x, speed: speed ?? 0, heard: tick * 100 });
    }
    expect(refused).toBe(true);
    // Left standing for five seconds it is at rest again: the next stretch is taken from a standstill.
    const rested = { ...car, speed: kind.road, heard: 0 };
    const fresh = freshPace(5000);
    const from = mayHaveDriven(kind, road, fresh, rested, rested.x + 4, 8, 5000);
    expect(from).toBeLessThan(kind.off);
  });

  test("a heading is one of eight, clockwise from east; a road is a little wider to the world than to a page", () => {
    expect([headOf(1, 0, 9), headOf(1, 1, 9), headOf(0, 1, 9), headOf(-1, 1, 9)]).toEqual([0, 1, 2, 3]);
    expect([headOf(-1, 0, 9), headOf(-1, -1, 9), headOf(0, -1, 9), headOf(1, -1, 9)]).toEqual([4, 5, 6, 7]);
    expect(headOf(0, 0, 5)).toBe(5);
    const wide = nearRoad(road);
    expect([road(0, PX + 4), wide(0, PX + 4), wide(0, PX + 12)]).toEqual([false, true, false]);
  });
});

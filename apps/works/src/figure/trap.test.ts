/**
 * The trap where driving goes wrong: a tap toward ground it cannot reach, getting down while a
 * direction is held, and leaving a road. Over plain solids drawn here, and the test country
 * (`test/country.ts`) for getting down.
 */
import { describe, expect, test } from "bun:test";

import { type Solid, unsound } from "@sequoia-leaf/factory";
import { IN_THE_WAY, paceAfter } from "@sequoia-leaf/land";

import { testCountry } from "../../test/country.ts";
import { fromCountry } from "../origin.ts";
import { Abroad } from "./abroad.ts";
import { COUNTRY_MOST } from "./route.ts";
import { CountrySolid } from "./solid.ts";
import { Trap, TRAP_KIND } from "./trap.ts";

/** Nothing solid anywhere. */
const OPEN: Solid = { version: () => 0, at: () => null };
/** A wall a tile thick across all the land, from x = 64 to 80. */
const WALL: Solid = { version: () => 0, at: (x) => (x >= 64 && x < 80 ? IN_THE_WAY : null) };

/** Steps a frame at a time at 60 a second until `done` or `most` seconds; gives back the seconds taken. */
function run(step: (dt: number) => void, done: () => boolean, most: number): number {
  let t = 0;
  for (; t < most && !done(); t += 1 / 60) step(1 / 60);
  return t;
}

describe("the trap, where driving goes wrong", () => {
  test("a tap toward ground it cannot reach never freezes the page: it drives as near as it can, looks again a frame later, and gives up", () => {
    const t = new Trap(8, 8, 0, () => {});
    expect(t.driveAlong(WALL, [{ x: 160, y: 8 }], COUNTRY_MOST)).toBe(true);
    let longest = 0;
    run(
      (dt) => {
        const began = performance.now();
        t.step(dt, WALL, () => true);
        longest = Math.max(longest, performance.now() - began);
        expect(unsound(WALL, t.x, t.y)).toBeNull();
      },
      () => false,
      5,
    );
    expect(t.bound).toBeNull();
    expect(t.speed).toBe(0);
    expect(t.x).toBeGreaterThan(48);
    expect(t.x).toBeLessThan(64);
    expect(longest).toBeLessThan(100);
  });

  test("leaving a road straight ahead, it coasts down to the ground's pace by the vehicles rule, never by its brake", () => {
    const t = new Trap(0, 0, 0, () => {});
    t.steer(1, 0);
    run(
      (dt) => t.step(dt, OPEN, () => true),
      () => t.speed >= TRAP_KIND.road,
      5,
    );
    expect(t.speed).toBe(TRAP_KIND.road);
    t.step(0.1, OPEN, () => false);
    expect(t.speed).toBeCloseTo(paceAfter(TRAP_KIND, TRAP_KIND.road, TRAP_KIND.off, 0.1), 3);
  });

  test("called again while a direction is held, it draws up and you get down", () => {
    const region = testCountry();
    const solid = new CountrySolid(region);
    const start = fromCountry(32_744 * 16 + 8, 33_052 * 16 + 8);
    const me = new Abroad(region, solid, start);
    me.figure.way = 2;
    me.call();
    run(
      (dt) => me.step(dt),
      () => me.phase === "riding",
      2,
    );
    const held = (dt: number): void => {
      me.steer(1, 0);
      me.step(dt);
    };
    run(held, () => false, 0.5);
    expect(me.call()).toBe(true);
    const took = run(held, () => me.phase !== "riding", 3);
    expect(me.phase).not.toBe("riding");
    expect(took).toBeLessThan(1.5);
  });
});

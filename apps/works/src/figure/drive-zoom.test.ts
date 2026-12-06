/**
 * The zoom the view is driven at (`drive-zoom.ts`): the step for the trap's ground, a change of ground
 * held a breath first, the steps spread over about a second, a player's own zoom kept as an offset,
 * and the step stood at before getting up gone back to.
 */
import { describe, expect, test } from "bun:test";

import { DriveZoom, type Steps } from "./drive-zoom.ts";
import { DRIVE } from "./feel.ts";
import type { Ground } from "./reins.ts";

/** Open ground and lanes at step 4, roads at 2; steps 1 to 8 stood at. */
const STEPS: Steps = { least: 1, most: 8, of: (g) => (g === "road" ? 2 : 4) };
const FRAME = 1 / 60;

/** Frames of a zoom driven on grounds over time (`ground(t)`), from step `at`: the step at each frame, and when each change was made. */
function run(
  z: DriveZoom,
  ground: (t: number) => Ground | null,
  seconds: number,
  at: number,
): { at: number; changes: number[] } {
  const changes: number[] = [];
  for (let t = 0; t < seconds; t += FRAME) {
    const to = z.next(FRAME, ground(t), at, STEPS);
    if (to !== at) changes.push(t);
    at = to;
    z.stood(at);
  }
  return { at, changes };
}

describe("the zoom the view is driven at", () => {
  test("getting up, it steps out to the ground's step, spread over about a second; getting down, back to where it stood", () => {
    const z = new DriveZoom();
    const up = run(z, () => "off", 2, 8);
    expect(up.at).toBe(4);
    expect(up.changes.at(-1) ?? 0).toBeGreaterThan(0.7);
    expect(up.changes.at(-1) ?? 0).toBeLessThan(1.3);
    const down = run(z, () => null, 2, up.at);
    expect(down.at).toBe(8);
    expect(z.on).toBe(false);
  });

  test("a road's step is taken only once the trap has held the road a breath, so a lane's mouth never flaps it", () => {
    const z = new DriveZoom();
    // On a lane, across a road's mouth for under a breath at a time, again and again.
    const mouth = run(z, (t) => (t > 0.1 && t % 0.6 < DRIVE.breath * 0.8 ? "road" : "lane"), 6, 4);
    expect(mouth.changes).toEqual([]);
    const road = run(z, () => "road", 2, mouth.at);
    expect(road.at).toBe(2);
    expect(road.changes[0] ?? 0).toBeGreaterThanOrEqual(DRIVE.breath - 1e-9);
  });

  test("a player's own zoom while driving is kept as an offset from the ground's step, not fought", () => {
    const z = new DriveZoom();
    const up = run(z, () => "off", 2, 8);
    // The player zooms in a step; the ground's step stays 4, so the view stays at 5.
    const kept = run(z, () => "off", 2, up.at + 1);
    expect(kept.at).toBe(5);
    expect(kept.changes).toEqual([]);
    // Onto a road: its step and the player's offset, 3.
    expect(run(z, () => "road", 3, kept.at).at).toBe(3);
  });
});

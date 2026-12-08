/**
 * The town's guide and Guild Town's gate out to the country (`guide.ts`, `countrygate.ts`): with the
 * country shut the tour is the town's own five stops, as ever; while the town has the gate, the gate is
 * its last stop, the view brought to it and its ring where you stand to go out by it; and below it the way
 * out goes on through the near ferns, where before the view showed a flat dark band, over a floor that
 * goes dark evenly, where before a straight dark strip ran behind the dock.
 */
import { describe, expect, test } from "bun:test";

import { BOUNDS, piece, place } from "@sequoia-leaf/town/map/map.ts";

import { openGate } from "./countrygate.ts";
import { deepFloor, NEAR, NEAR_DARK, nearFerns, wayOut } from "./ground.ts";
import { GUIDE_STEPS, guideSteps } from "./guide.ts";

/** Each sentence of a text: ended by a full stop, a question mark or an exclamation mark. */
const sentences = (text: string): string[] =>
  text
    .split(/(?<=[.?!])\s+/)
    .map((s) => s.trim())
    .filter((s) => s !== "");

describe("the guide and the country's gate", () => {
  test("with the country shut, the tour is the town's own five stops", () => {
    openGate(false);
    expect(guideSteps()).toBe(GUIDE_STEPS);
    expect(guideSteps().map((s) => s.place)).toEqual(["works", "table", "grove", "treasury", "quests"]);
  });

  test("while the town has the gate, the gate is the last stop: the view on it, the ring where you stand to go out", () => {
    openGate(true);
    const steps = guideSteps();
    expect(steps.slice(0, -1)).toEqual([...GUIDE_STEPS]);
    const last = steps.at(-1);
    const gate = piece("country-gate");
    expect([last?.id, last?.place, last?.title]).toEqual(["country", "country", "Guild Town's gate"]);
    expect(last?.ring).toEqual(place("country").stand);
    expect(Math.abs((last?.at.x ?? 0) - gate.x)).toBeLessThan(8);
    expect(last?.at.y).toBeLessThan(gate.y);
    // Its card at the top: at the town's bottom edge a card over the dock would take the view past it.
    expect(steps.map((s) => s.high === true)).toEqual([false, false, false, false, false, true]);
    // Plain words: short sentences.
    for (const s of sentences(last?.text ?? "")) expect(s.split(/\s+/).length).toBeLessThanOrEqual(25);
  });
});

describe("the way out under the gate", () => {
  test("while the town has the gate, its path goes on south through the near ferns and out of the picture; no fern closes it", () => {
    openGate(true);
    const gate = piece("country-gate");
    const way = wayOut(gate);
    // Every row of the near strip from the gate's foot to its bottom edge.
    expect(way[0]?.y).toBe(Math.round(gate.y) - NEAR.y);
    expect(way.at(-1)?.y).toBe(NEAR.h - 1);
    for (const r of way) expect(r.x).toBe(Math.round(gate.x) - NEAR.x);
    for (const f of nearFerns(way))
      for (const r of way.filter((row) => row.y === f.y)) expect(Math.abs(f.x - r.x)).toBeGreaterThan(r.half);
    // The ferns it parts are those rooted on it, no others.
    expect(nearFerns([]).length - nearFerns(way).length).toBeGreaterThan(0);
  });

  test("with the country shut there is no way out, and the near ferns are as they were", () => {
    expect(wayOut(null)).toEqual([]);
    expect(nearFerns(wayOut(null))).toEqual(nearFerns([]));
  });
});

describe("the near edge's floor", () => {
  test("below the town's foot the clearing's floor runs on until the near edge has made it wholly dark: no straight line under the dock", () => {
    const foot = BOUNDS.y + BOUNDS.h;
    const dark = NEAR.y + NEAR_DARK.to;
    // The lowest view goes 24 below the foot (`townscene.ts`'s `CAMERA`): all of it the clearing's floor.
    expect(dark).toBeGreaterThan(foot + 24);
    for (let x = BOUNDS.x; x < BOUNDS.x + BOUNDS.w; x += 7) {
      for (let y = foot; y <= dark; y++) expect(deepFloor(x, y)).toBe(false);
      expect(deepFloor(x, dark + 1)).toBe(true);
    }
    // Beside the town, the forest's floor as before.
    expect(deepFloor(BOUNDS.x - 1, foot)).toBe(true);
    expect(deepFloor(BOUNDS.x + BOUNDS.w, foot)).toBe(true);
  });
});

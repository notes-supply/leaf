/**
 * The town's guide and Guild Town's gate out to the country (`guide.ts`, `countrygate.ts`): with the
 * country shut the tour is the town's own five stops, as ever; while the town has the gate, the gate is
 * its last stop, the view brought to it and its ring where you stand to go out by it.
 */
import { describe, expect, test } from "bun:test";

import { piece, place } from "@sequoia-leaf/town/map/map.ts";

import { openGate } from "./countrygate.ts";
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
    // Plain words: short sentences.
    for (const s of sentences(last?.text ?? "")) expect(s.split(/\s+/).length).toBeLessThanOrEqual(25);
  });
});

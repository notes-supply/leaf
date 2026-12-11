import { describe, expect, test } from "bun:test";

import { kindOf } from "@sequoia-leaf/town/map/kinds.ts";
import { piece, place } from "@sequoia-leaf/town/map/map.ts";

import { townLogMarks } from "./hollowlog.ts";
import { STOPS } from "./tour.ts";

const LOG = townLogMarks();

describe("the Hollow's log in the town", () => {
  test("its lights are where its lantern hangs, reaching its door, and between its two windows, reaching both", () => {
    const [lantern, lit] = kindOf("hollow").lights ?? [];
    if (!lantern || !lit) throw new Error("the Hollow has two lights");
    // The lantern's flame is three pixels under where it hangs from; the door's middle is half the log's height up.
    expect({ x: lantern.x, y: lantern.y - 3 }).toEqual(LOG.lamp);
    expect(Math.hypot(lantern.x, lantern.y + 17)).toBeLessThan(lantern.r * 0.7);
    const [a, b] = LOG.windows;
    expect(lit.x).toBe(Math.floor((a.x + b.x) / 2));
    for (const w of LOG.windows) expect(Math.hypot(w.x - lit.x, w.y - lit.y)).toBeLessThan(lit.r * 0.6);
  });

  test("its ground runs from the near edge of its door to its far end", () => {
    const [box] = kindOf("hollow").blocks ?? [];
    expect([box?.x, (box?.x ?? 0) + (box?.w ?? 0)]).toEqual([-LOG.mouth, LOG.long]);
  });

  test("its prompt floats over the lantern's twig and the pipe, and whoever uses it stands beside the door, not in it", () => {
    const at = piece("hollow");
    const { prompt, stand, face } = place("hollow");
    // A prompt is 9 of the town's pixels tall where it is tallest but on a phone, 13 there; the twig rises 9 over where the lantern hangs.
    expect(prompt.y - at.y + 13).toBeLessThanOrEqual(Math.min(LOG.lamp.y, LOG.chimney.y) - 9);
    // On the ground before the log, at the door's near edge, facing in along the log.
    expect(stand.y).toBeGreaterThan(at.y);
    expect(stand.x - at.x).toBeLessThanOrEqual(-LOG.mouth);
    expect(stand.x - at.x).toBeGreaterThan(-LOG.mouth * 2);
    expect(face).toBe(2);
  });

  test("the guide's tour stops at it straight after the Grove, which it is beside", () => {
    const stops = STOPS.map((s) => s.place);
    expect(stops.indexOf("hollow")).toBe(stops.indexOf("grove") + 1);
  });
});

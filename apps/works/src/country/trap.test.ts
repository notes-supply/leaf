import { describe, expect, test } from "bun:test";

import { blendOf, faceOf, stepOf } from "./trap.ts";

const seen = (speed: number, wheel: number) => ({ x: 0, y: 0, heading: 0, speed, wheel, arrived: speed === 0 });

describe("the trap as it is drawn", () => {
  test("turning a full circle, it faces each of sixteen ways in turn, never skipping one, its pictures always whole", () => {
    let was = faceOf(0);
    for (let k = 1; k <= 3600; k++) {
      const heading = (k / 3600) * 2 * Math.PI;
      const face = faceOf(heading);
      expect([was, (was + 1) % 16]).toContain(face);
      expect(blendOf(heading).reduce((n, f) => n + f.weight, 0)).toBeCloseTo(1, 9);
      was = face;
    }
    // East, south, west and north: the side, the front, the side turned over, the back.
    expect([0, 0.5, 1, 1.5].map((q) => faceOf(q * Math.PI))).toEqual([0, 4, 8, 12]);
  });

  test("its legs and spokes never change faster than the eye follows, at any pace; standing, it now and then swishes its tail", () => {
    for (const speed of [0.5, 4, 28, 72]) {
      let [legs, spokes, was] = [0, 0, stepOf(seen(speed, 0), 0)];
      for (let f = 1; f <= 600; f++) {
        const now = stepOf(seen(speed, (speed * f) / 600), f / 600);
        legs += now.moment === was.moment ? 0 : 1;
        spokes += now.turned === was.turned ? 0 : 1;
        was = now;
      }
      expect(legs).toBeLessThanOrEqual(20);
      expect(spokes).toBeLessThanOrEqual(26);
      expect(legs).toBeGreaterThan(0);
    }
    const standing = Array.from({ length: 62 }, (_, k) => stepOf(seen(0, 10), k / 10).moment);
    expect(new Set(standing)).toEqual(new Set([0, 3]));
  });
});

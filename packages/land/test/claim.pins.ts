/**
 * From where a free home plot may be claimed (`claim.ts`): from on it, and from at its gate, a few
 * tiles of the gate's middle, whatever ground that is; from nowhere else. Read on the test region's
 * metropolis, every home plot of it.
 */
import { describe, expect, test } from "bun:test";

import { keptRegion, keptTown } from "../src/cache.ts";
import { GATE_REACH, gatesNear, mayClaimFrom, STARTER } from "../src/index.ts";

const game = STARTER;
const region = keptRegion(game, 7);
keptTown(game, region, 0);
const { layout } = region;
/** With its gate, which every home plot has. */
const homes = layout.homes(0).flatMap((plot) => (plot.gate === null ? [] : [{ plot, gate: plot.gate }]));
/** The eight ways round. */
const ROUND = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [0.7, 0.7],
  [-0.7, 0.7],
  [0.7, -0.7],
  [-0.7, -0.7],
] as const;

describe("from where a plot may be claimed", () => {
  test("from anywhere on it, and from a few tiles round the middle of its gate, on whatever ground; from no further", () => {
    expect(homes.length).toBeGreaterThan(400);
    let offIt = 0;
    for (const { plot, gate } of homes) {
      const [gx, gy] = [gate.x + 0.5, gate.y + 0.5];
      // The gate's tile is the plot's own: a way to the plot ends on the plot.
      expect(layout.siteAt(gate.x, gate.y)).toBe(plot);
      expect(mayClaimFrom(layout, gx, gy, plot)).toBe(true);
      for (const [dx, dy] of ROUND) {
        for (const far of [0.5, 1, 2, GATE_REACH - 0.01]) {
          const [x, y] = [gx + dx * far, gy + dy * far];
          expect(mayClaimFrom(layout, x, y, plot)).toBe(true);
          expect(gatesNear(layout, x, y)).toContain(plot);
          if (layout.siteAt(Math.floor(x), Math.floor(y)) !== plot) offIt++;
        }
        // Past the gate's reach only the plot's own ground is where it is claimed from.
        const [x, y] = [gx + dx * (GATE_REACH + 1.5), gy + dy * (GATE_REACH + 1.5)];
        expect(mayClaimFrom(layout, x, y, plot)).toBe(layout.siteAt(Math.floor(x), Math.floor(y)) === plot);
        expect(gatesNear(layout, x, y)).not.toContain(plot);
      }
      // Deep in the plot, far from any gate, it is claimed from there and no other is.
      const [mx, my] = [plot.cut.x + 0.5, plot.cut.y + 0.5];
      if (layout.siteAt(Math.floor(mx), Math.floor(my)) === plot) expect(mayClaimFrom(layout, mx, my, plot)).toBe(true);
    }
    // Most of the ground at a gate is not the plot's own: the rule is what lets a claim be made from it.
    expect(offIt).toBeGreaterThan(homes.length);
  });

  test("a plot is never claimed from afar: from on another plot only within its own gate's reach, and the nearest gate is said first", () => {
    let facing = 0;
    for (const { plot: a, gate } of homes) {
      const [gx, gy] = [gate.x + 0.5, gate.y + 0.5];
      const near = gatesNear(layout, gx, gy);
      // At the middle of its own gate, its own is the nearest; any other said there has its gate within reach too.
      expect(near[0]).toBe(a);
      for (const b of near.slice(1)) {
        facing++;
        expect(b.gate === null ? 99 : Math.hypot(b.gate.x - gate.x, b.gate.y - gate.y)).toBeLessThanOrEqual(GATE_REACH);
      }
      for (const { plot: b, gate: other } of homes) {
        if (b === a || Math.hypot(other.x - gate.x, other.y - gate.y) <= 2 * GATE_REACH + 2) continue;
        // From another plot's gate, and from anywhere round it, this one is not claimed.
        expect(mayClaimFrom(layout, other.x + 0.5, other.y + 0.5, a)).toBe(false);
        break;
      }
    }
    // A few plots do face each other gate to gate: there either may be claimed, and a claim names which.
    expect(facing).toBeGreaterThan(0);
    expect(facing).toBeLessThan(homes.length / 10);
  });
});

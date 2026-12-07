/**
 * A road held at the driving rung (`reins.ts`, `Trap.holdsRoad`). A key held without change keeps
 * the trap on its road whatever the road does: round its bend and over its bridge. A fresh press is
 * judged as the near steps judge joining (`DRIVE.join`), so pressing again the way you want to go
 * leaves the road. At the near steps the keys are judged as ever.
 *
 * Held west along a road that turned north onto a bridge, the trap used to let go of it at the bend
 * (north is a quarter turn from west, past `DRIVE.keep`), run on west into the river's bank and stand
 * there with the key held.
 */
import { describe, expect, test } from "bun:test";

import { type Place, type Solid, unsound } from "@sequoia-leaf/factory";

import { HALVES, linesOf } from "./lines.ts";
import { Trap } from "./trap.ts";

/** A road from the east running west to a bend, then north over a river on a bridge. */
const BEND: Place = { x: 1200, y: 1000 };
const ROAD = linesOf([
  {
    kind: "road",
    half: HALVES.road,
    points: [{ x: 2400, y: 1000 }, BEND, { x: 1200, y: 100 }],
  },
]);
/** The river: a band of deep water across the country, but where the bridge carries the road over it. */
const RIVER = { top: 500, bottom: 700, bridge: 24 } as const;
const SOLID: Solid = {
  version: () => 0,
  at: (x, y) => (y >= RIVER.top && y < RIVER.bottom && Math.abs(x - BEND.x) > RIVER.bridge ? "water" : null),
};
/** Road ground: the road's breadth either side of its line. */
const PAVED = (x: number, y: number): boolean =>
  (Math.abs(y - BEND.y) <= HALVES.road && x >= BEND.x - HALVES.road) ||
  (Math.abs(x - BEND.x) <= HALVES.road && y <= BEND.y + HALVES.road);

/** The trap on the road east of the bend, heading west; at the driving rung or a near step. */
function trapOnRoad(drivingRung: boolean): Trap {
  const trap = new Trap(2000, BEND.y, Math.PI, ROAD);
  trap.holdsRoad = () => drivingRung;
  return trap;
}

/** Drives `seconds` at 60 frames a second with the keys `dx`, `dy` held (0, 0: let go), or until `done`; gives back every place it was at. */
function drive(trap: Trap, seconds: number, dx: number, dy: number, done: () => boolean = () => false): Place[] {
  trap.steer(dx, dy);
  const path: Place[] = [];
  for (let t = 0; t < seconds && !done(); t += 1 / 60) {
    trap.step(1 / 60, SOLID, PAVED);
    path.push({ x: trap.x, y: trap.y });
  }
  return path;
}

describe("a road held at the driving rung", () => {
  test("A held from east of the bend keeps the road round the bend and over the bridge", () => {
    const trap = trapOnRoad(true);
    const path = drive(trap, 8, -1, 0, () => trap.y < RIVER.top - 60);
    // Over the bridge and on north, never off the road's breadth after the bend, never in the river.
    expect(trap.y).toBeLessThan(RIVER.top - 60);
    const north = path.filter((p) => p.y < BEND.y - 2 * HALVES.road);
    expect(Math.max(...north.map((p) => Math.abs(p.x - BEND.x)))).toBeLessThan(HALVES.road);
    expect(path.every((p) => unsound(SOLID, p.x, p.y) === null)).toBe(true);
  });

  test("let go at the bend and pressed again, A leaves the road west", () => {
    const trap = trapOnRoad(true);
    drive(trap, 8, -1, 0, () => trap.y < BEND.y - 80);
    expect(trap.y).toBeLessThan(BEND.y - 80);
    drive(trap, 1, 0, 0);
    const at = { x: trap.x, y: trap.y };
    drive(trap, 1.5, -1, 0);
    // Free steering west: well off the road, about as far north as it was let go.
    expect(trap.x).toBeLessThan(BEND.x - 150);
    expect(Math.abs(trap.y - at.y)).toBeLessThan(40);
  });

  test("at a near step, A held lets go of the road at the bend as ever", () => {
    const trap = trapOnRoad(false);
    drive(trap, 4, -1, 0);
    // West off the road at the bend, never up to the river or its bridge.
    expect(trap.x).toBeLessThan(BEND.x - 150);
    expect(trap.y).toBeGreaterThan(RIVER.bottom + 100);
  });
});

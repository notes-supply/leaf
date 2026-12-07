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

import { HALVES, type Line, type Lines, linesOf } from "./lines.ts";
import { Trap } from "./trap.ts";

/** A road from the east running west to a bend, then north over a river on a bridge. */
const BEND: Place = { x: 1200, y: 1000 };
const ROAD_LINE: Line = {
  id: "road:1",
  kind: "road",
  half: HALVES.road,
  points: [{ x: 2400, y: 1000 }, BEND, { x: 1200, y: 100 }],
};
const ROAD = linesOf([ROAD_LINE]);
/** The same road laid out again at every look, as the region's lines are when a town's part comes: new objects, the same road. */
const REBUILT: Lines = { near: (x, y, r) => linesOf([{ ...ROAD_LINE, points: [...ROAD_LINE.points] }]).near(x, y, r) };
/**
 * Two roads meeting at a right angle: one from the east ending at the bend, and one from the north
 * ending there too (its points run toward the bend), so going on into it is going back along its points.
 */
const MEETING = linesOf([
  { id: "road:2", kind: "road", half: HALVES.road, points: [{ x: 2400, y: 1000 }, BEND] },
  { id: "road:3", kind: "road", half: HALVES.road, points: [{ x: 1200, y: 100 }, BEND] },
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
function trapOnRoad(drivingRung: boolean, lines: Lines = ROAD): Trap {
  const trap = new Trap(2000, BEND.y, Math.PI, lines);
  trap.holdsRoad = () => drivingRung;
  return trap;
}

/**
 * Drives `seconds` at 60 frames a second with the keys `dx`, `dy` held (0, 0: let go), or until
 * `done`; `presses`, how many times a walking key has gone down so far. Gives back every place it was at.
 */
function drive(
  trap: Trap,
  seconds: number,
  dx: number,
  dy: number,
  done: () => boolean = () => false,
  presses = 1,
): Place[] {
  trap.steer(dx, dy, 0, presses);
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

  test("a road laid out again as a town's part comes is the same road: a held key keeps it over the bridge", () => {
    const trap = trapOnRoad(true, REBUILT);
    drive(trap, 8, -1, 0, () => trap.y < RIVER.top - 60);
    expect(trap.y).toBeLessThan(RIVER.top - 60);
  });

  test("at the end of one road a held key goes on into the road it meets at a right angle, not back off its end", () => {
    const trap = trapOnRoad(true, MEETING);
    const path = drive(trap, 6, -1, 0, () => trap.y < BEND.y - 400);
    expect(trap.y).toBeLessThan(BEND.y - 400);
    // Never south of the bend, past the end of the road from the north.
    expect(Math.max(...path.map((p) => p.y))).toBeLessThan(BEND.y + HALVES.road);
  });

  test("a key let go and pressed again within one frame is a fresh press: it leaves the road west", () => {
    const trap = trapOnRoad(true);
    drive(trap, 8, -1, 0, () => trap.y < BEND.y - 80);
    expect(trap.y).toBeLessThan(BEND.y - 80);
    // The same key down again before the next frame: the same keys, one more press. Held, it would run
    // on up the road (about 300 pixels in this time); pressed again, it turns west off it.
    drive(trap, 0.8, -1, 0, () => false, 2);
    expect(trap.x).toBeLessThan(BEND.x - 80);
    expect(trap.y).toBeGreaterThan(RIVER.bottom);
  });

  test("a fresh press leaving the road near where it meets another forgets the road it was to go on into", () => {
    const trap = trapOnRoad(true, MEETING);
    // Held west into the meeting, the way on north into the other road planned and the corner begun.
    drive(trap, 6, -1, 0, () => trap.x < BEND.x + 50);
    // Pressed north-east afresh, within a quarter turn of neither road: free steering, never up the other road.
    drive(trap, 1.2, 1, -1, () => false, 2);
    expect(trap.x).toBeGreaterThan(BEND.x + 150);
  });
});

/**
 * Getting down from the trap (`abroad.ts`): you are set down where you have room to stand, a figure's
 * own feet and half a tile more each side and up clear of deep water and anything solid, and where
 * you can step to straight from the trap. On its near side where that has room; else the nearest
 * spot round it that has.
 *
 * Driven into a river's bank, the trap stood with deep water west of it and the corner of a water
 * tile just south-west; you were set down on its near side, south, with your feet clear by the
 * walking rule but six pixels below that corner, so your body stood over the river.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { type Solid, unsound } from "@sequoia-leaf/factory";
import { WATER } from "@sequoia-leaf/land";

import { testCountry } from "../../test/country.ts";
import { runAt } from "../origin.ts";
import { Abroad } from "./abroad.ts";

afterEach(() => runAt({ x: 0, y: 0 }));

/** A bank in the north-west corner of the test country (no roads near): deep water west of x 1000 down to the row at y 1008, and all of it west of x 952. */
const SHORE = { x: 1000, y: 1008, beyond: 952 } as const;
const BANK: Solid = {
  version: () => 0,
  at: (x, y) => ((x < SHORE.x && y < SHORE.y) || x < SHORE.beyond ? WATER : null),
};
/** Room to stand: a figure's feet and half a tile each side and up (`unsound`'s box). */
const ROOM = 8;

/** Steps `abroad` at 60 frames a second until `done`, ten seconds at most. */
function until(abroad: Abroad, done: () => boolean): void {
  for (let k = 0; k < 600 && !done(); k++) abroad.step(1 / 60);
}

describe("getting down from the trap", () => {
  test("at a river's bank, you are set down with room to stand, not at the lip of the water", () => {
    const abroad = new Abroad(testCountry(), BANK, { x: 1100, y: 986 });
    // Facing south, the trap is called just south of you: at y 1000, on the row the water reaches.
    abroad.figure.way = 0;
    expect(abroad.call()).toBe(true);
    until(abroad, () => abroad.phase === "riding");
    const trap = abroad.trap;
    expect(trap?.y).toBe(1000);
    // Driven west until the bank stops it.
    abroad.steer(-1, 0);
    until(abroad, () => (trap?.x ?? 0) < SHORE.x + 8 && trap?.speed === 0);
    abroad.steer(0, 0);
    expect(trap?.x).toBeLessThan(SHORE.x + 8);
    expect(abroad.call()).toBe(true);
    until(abroad, () => abroad.phase === "foot");
    const you = abroad.figure;
    expect(unsound(BANK, you.x, you.y)).toBeNull();
    expect(unsound(BANK, you.x, you.y, ROOM)).toBeNull();
    // Beside the trap still: a step or two from it.
    expect(Math.hypot(you.x - (trap?.x ?? 0), you.y - (trap?.y ?? 0))).toBeLessThan(40);
  });

  test("the whole of the room is clear, not samples a boulder's foot falls between, and the square you are in comes before the ring round it", () => {
    // A boulder's foot three pixels across, inside the room of the trap's near side but on none of its corners.
    const BOULDER: Solid = {
      version: () => 0,
      at: (x, y) => (x >= 1117 && x < 1120 && y >= 994 && y < 997 ? "in-the-way" : null),
    };
    const abroad = new Abroad(testCountry(), BOULDER, { x: 1100, y: 986 });
    // Facing south: the trap is called just south of you, end on, its near side east (1114, 1000).
    abroad.figure.way = 0;
    expect(abroad.call()).toBe(true);
    until(abroad, () => abroad.phase === "riding");
    expect([abroad.trap?.x, abroad.trap?.y]).toEqual([1100, 1000]);
    expect(abroad.call()).toBe(true);
    until(abroad, () => abroad.phase === "foot");
    const you = abroad.figure;
    // Every pixel of the room clear.
    for (let y = you.y - ROOM; y <= you.y; y++)
      for (let x = you.x - ROOM; x <= you.x + ROOM; x++) expect(BOULDER.at(x, y)).toBeNull();
    // On the square the near side is in (a little below its middle), before any of the ring round it.
    expect([you.x, you.y]).toEqual([1116, 1005]);
  });
});

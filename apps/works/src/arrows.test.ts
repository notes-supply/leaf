/**
 * The belt arrows' switch (`arrows.ts`): until the player chooses, they move, or stand still where
 * the system asks for less motion; the choice is kept on the device and read back; and standing
 * still, every grade's march is at its first step whatever the clock says, while moving it goes on.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { outside, type Store } from "@sequoia-leaf/kit/net.ts";

import { arrowsStill, followArrows, setArrowsStill } from "./arrows.ts";
import { MARCH, marchAt, marching, STEPS, TILE } from "./art/belts.ts";
import { parseScreen, screen } from "./yard.ts";

/** A browser's storage that keeps what it is given. */
function memory(): Store & { kept: Map<string, string> } {
  const kept = new Map<string, string>();
  return {
    kept,
    getItem: (name) => kept.get(name) ?? null,
    setItem: (name, text) => void kept.set(name, text),
    removeItem: (name) => void kept.delete(name),
    key: (n) => [...kept.keys()][n] ?? null,
    get length() {
      return kept.size;
    },
  };
}

/** The browser's own storage, put back after each test. */
const store = outside.store.bind(outside);
afterEach(() => {
  outside.store = store;
  delete screen.arrows;
  marching.still = () => false;
});

describe("the belt arrows' switch", () => {
  test("until it is chosen, the arrows move, but stand still where the system asks for less motion", () => {
    expect([arrowsStill(false), arrowsStill(true)]).toEqual([false, true]);
  });

  test("chosen, it is kept on this device and read back, over what the system asks", () => {
    const kept = memory();
    outside.store = () => kept;
    setArrowsStill(true);
    expect([arrowsStill(false), arrowsStill(true)]).toEqual([true, true]);
    const text = kept.kept.get("works.screen.v1") ?? null;
    expect(parseScreen(text).arrows).toBe("still");
    setArrowsStill(false);
    expect([arrowsStill(false), arrowsStill(true)]).toEqual([false, false]);
    expect(parseScreen(kept.kept.get("works.screen.v1") ?? null).arrows).toBe("moving");
  });

  test("standing still, every grade's march is at its first step however the clock goes; moving, it marches", () => {
    for (const t of [0, 1.5, 37.25, 1000.9]) expect(marchAt(t, true)).toEqual(MARCH.map(() => 0));
    expect(marchAt(37.25, false)).toEqual(MARCH.map((pace) => Math.floor(37.25 * pace * TILE) % STEPS));
    // Grade IV and up, which seemed to flash, march on from one moment to the next.
    expect(marchAt(10.1, false).slice(4)).not.toEqual(marchAt(10.2, false).slice(4));
  });

  test("the yard's march follows the switch once told to", () => {
    expect(marchAt(10.1)).toEqual(marchAt(10.1, false));
    followArrows();
    setArrowsStill(true);
    expect(marchAt(10.1)).toEqual(MARCH.map(() => 0));
    setArrowsStill(false);
    expect(marchAt(10.1)).toEqual(marchAt(10.1, false));
  });
});

/**
 * The road held more strongly (`reins.ts`) only while the view is at the driving rung, not whenever a
 * road step is set: near in, in a lane or on a road, the trap is steered as the near steps steer it.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { create, type Place, type Solid, type Yard } from "@sequoia-leaf/factory";

import { testCountry } from "../../test/country.ts";
import { runAt } from "../origin.ts";
import { drivenRoad, DRIVING_STEP } from "../zoom.ts";
import { Out } from "./out.ts";

afterEach(() => {
  runAt({ x: 0, y: 0 });
  Object.assign(drivenRoad, { step: null, atRung: false });
});

const OPEN: Solid = { version: () => 0, at: () => null };
const doorOf = (y: Yard): Place => ({ x: y.land.depot[0] * 16 + 8, y: (y.land.depot[1] + 2) * 16 + 3 });

describe("the road held at the driving rung", () => {
  test("is held so only while the view is at the driving rung, whatever road step is set", () => {
    const y = create({ seed: 4, tier: 4 });
    const out = new Out(testCountry(), OPEN, () => y, doorOf(y));
    Object.assign(drivenRoad, { step: DRIVING_STEP, atRung: false });
    expect(out.abroad.roadHold()).toBe(false);
    Object.assign(drivenRoad, { atRung: true });
    expect(out.abroad.roadHold()).toBe(true);
  });
});

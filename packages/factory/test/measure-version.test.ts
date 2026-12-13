/**
 * How pieces behave as a design is measured, held to three real designs (`boxproof.ts`) at `MEASURE_VERSION`: a
 * design's stamp (`designStamp`) reads its kinds' and recipes' numbers, but not how the rules carry, make and hand
 * things on. A change that moves what these measure moved what blocks do: move `MEASURE_VERSION` with the numbers
 * here, and every design is measured again by Leaf (`toMeasure`). Left where it is, every box would quietly do what
 * its block no longer does.
 */
import { expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { brass, coilsAndBulbs, largest } from "./boxproof.ts";

/** What a design measures, as these pins hold it: the span it comes round in, things in and out each span, and its draw in power. */
function measured(d: F.Design): unknown {
  const made = F.measureDesign(d);
  if (typeof made === "string") throw new Error(made);
  return { span: made.span, in: F.tally(made.ins), out: F.tally(made.outs), draw: made.draw / F.POWER };
}

test("three designs measure as they did at this measuring version: move it with them", () => {
  expect({
    version: F.MEASURE_VERSION,
    brass: measured(brass()),
    coilsAndBulbs: measured(coilsAndBulbs()),
    largest: measured(largest()),
  }).toEqual({
    version: 2,
    brass: { span: 7200, in: { brick: 180, glass: 360, ingot: 540, oil: 180 }, out: { brass: 180 }, draw: 20 },
    coilsAndBulbs: {
      span: 7200,
      in: { glass: 6480, ingot: 6480, wire: 19_440 },
      out: { bulb: 6480, coil: 6480 },
      draw: 144,
    },
    largest: {
      span: 7200,
      in: {
        coil: 25_920,
        copper: 25_920,
        creosote: 12_960,
        crystal: 25_920,
        frame: 12_960,
        pitch: 12_960,
        spirit: 25_920,
      },
      out: { cell: 25_920, fuel: 12_960, hull: 12_960 },
      draw: 720,
    },
  });
});

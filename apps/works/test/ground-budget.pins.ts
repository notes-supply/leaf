/**
 * What painting the country's ground costs (`docs/COUNTRY.md`, section 11: 200 ns a pixel), on the
 * test country (`test/country.ts`). It reads a clock, so it is not among the tests every change
 * runs: on another machine, or a busy one, its numbers move though nothing broke. Run it with
 * `bun run pins` after a change to `src/art/country/`, on a machine at rest.
 */
import { describe, expect, test } from "bun:test";

import { LAND } from "@sequoia-leaf/factory";

import { paintAll } from "../src/art/country/paint.ts";
import { floorOf, pack } from "../src/art/ground.ts";
import { GROUNDS, JOINS, testCountry } from "./country.ts";

const region = testCountry();
const PLACES = Object.entries({ ...GROUNDS, ...JOINS });

/** How long painting took, in milliseconds. */
function time(paint: () => void): number {
  const began = performance.now();
  paint();
  return performance.now() - began;
}

describe("the country's ground", () => {
  test("a chunk of every ground and every join paints within 200 ns a pixel on the build machine", () => {
    // Measured on the build machine (Bun 1.4.5, one core, 2026-12-06, the second pass), ns a pixel in
    // its time, the fastest of 40 rounds: grass 120, trees 99, clay 179, stone 125, water 64, road 163,
    // sand 134, shallows 101, marsh 129, bare rock 106, rock face 153, bridge 80, ford 112, square 136,
    // lake shore 132, gate 124.
    // Each is held by its fastest round, a round painting every place once, and in the build
    // machine's time: the yard's own floor is painted in the same rounds, and it paints a chunk in
    // `YARD` ns a pixel there at rest, so a machine busy with other work (as under `bun run verify`,
    // every workspace's tests at once) or another machine is allowed for.
    const YARD = 90;
    const yard = floorOf(LAND);
    const yardChunk = (out: Uint32Array, x0: number, y0: number): void => {
      for (let y = 0; y < 96; y++) for (let x = 0; x < 128; x++) out[y * 128 + x] = pack(yard(x0 + x, y0 + y, false));
    };
    const out = new Uint32Array(128 * 96);
    const round = (): number[] => [
      time(() => yardChunk(out, 768, 576)),
      ...PLACES.map(([, at]) => time(() => paintAll(region, at.x, at.y, 128, 96, out))),
    ];
    for (let k = 0; k < 10; k++) round();
    const best = round();
    for (let k = 1; k < 20; k++) round().forEach((ms, n) => (best[n] = Math.min(best[n] ?? ms, ms)));
    const scale = YARD / (((best[0] ?? 0) * 1e6) / (128 * 96));
    const over = PLACES.filter((_, n) => (((best[n + 1] ?? 0) * 1e6) / (128 * 96)) * scale > 200);
    expect(over.map(([name]) => name)).toEqual([]);
  });
});

/**
 * One painter, two callers: a chunk of the floor's country ground as the land's workers paint it
 * (`land.worker.ts`: `paintAll` on the region they open) and as the page's floor paints it
 * (`art/sited.ts`, the ground of a yard on its site), the same to the pixel, on a spread of chunks:
 * open ground, water and a lake's shore, a road and a bridge, the capital's square, a home site's
 * fence and gate. And what stands in a box (`standingIn`) the same from either: the workers make it
 * from the same function.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { LAND } from "@sequoia-leaf/factory";

import { GROUNDS, JOINS, testCountry } from "../../test/country.ts";
import { paintAll } from "../art/country/paint.ts";
import { standingIn } from "../art/country/standing.ts";
import { sitedGround } from "../art/sited.ts";
import { CHUNK } from "../floor.ts";
import { runAt } from "../origin.ts";

const region = testCountry();
/** The guild land runs with its corner here in the test country, far from every chunk below. */
const FAR = { x: 20_000 * 16, y: 20_000 * 16 };

afterEach(() => runAt({ x: 0, y: 0 }));

/** The chunk of the page's grid a place of the country lies in, as the floor cuts it: its box in the page's pixels. */
function chunkAt(x: number, y: number): { x: number; y: number; w: number; h: number } {
  const [px, py] = [x - FAR.x, y - FAR.y];
  return { x: Math.floor(px / CHUNK.w) * CHUNK.w, y: Math.floor(py / CHUNK.h) * CHUNK.h, ...CHUNK };
}

const PLACES = { ...GROUNDS, ...JOINS };

describe("a chunk of the floor's country ground", () => {
  test("is the same to the pixel whether the land's workers paint it or the page", () => {
    runAt(FAR);
    const ground = sitedGround(region, LAND);
    for (const [name, at] of Object.entries(PLACES)) {
      const box = chunkAt(at.x, at.y);
      // The country's ground alone: no yard lies over it, so the land's workers may paint it.
      const plain = ground.plain?.(box) ?? null;
      expect(plain, name).toEqual({ x: box.x + FAR.x, y: box.y + FAR.y });
      if (plain === null) continue;
      const page = new Uint32Array(box.w * box.h);
      const steps = ground.pixels(page, box, () => false);
      while (!steps.next().done);
      const worker = new Uint32Array(box.w * box.h);
      paintAll(region, plain.x, plain.y, box.w, box.h, worker);
      expect(worker, name).toEqual(page);
      // Not a chunk of one colour: what is being compared is the ground.
      expect(new Set(page).size, name).toBeGreaterThan(1);
    }
  });

  test("where the running yard's land lies over it, it is the page's to paint", () => {
    runAt(FAR);
    const ground = sitedGround(region, LAND);
    expect(ground.plain?.({ x: 0, y: 0, ...CHUNK })).toBeNull();
    expect(ground.plain?.({ x: -CHUNK.w * 4, y: -CHUNK.h * 4, ...CHUNK })).not.toBeNull();
  });

  test("with the country still coming (no region yet), the ground round the yard is plain and none of it is the workers'", () => {
    runAt(FAR);
    const ground = sitedGround(null, LAND);
    expect(ground.plain?.({ x: -CHUNK.w * 4, y: -CHUNK.h * 4, ...CHUNK })).toBeNull();
    // Once the country comes, the same box is the country's ground alone again.
    ground.countryCame(region);
    expect(ground.plain?.({ x: -CHUNK.w * 4, y: -CHUNK.h * 4, ...CHUNK })).not.toBeNull();
  });

  test("what stands in a box is what the page finds there itself", () => {
    const box = { x: JOINS.square.x - 400, y: JOINS.square.y - 300, w: 1000, h: 700 };
    const found = standingIn(region, box);
    expect(found.things.length).toBeGreaterThan(0);
    // The workers send it as the page would find it: the same function on the same region, through a message's copy.
    expect(structuredClone(found)).toEqual(standingIn(region, box));
  });
});

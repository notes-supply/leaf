/**
 * The country sketched on the page between a town's land and its far maps (`map/sketch.ts`): a block,
 * read with a texel's rim, is texel for texel the far map the plan would keep at its grain, rivers,
 * roads, squares and light alike; so blocks meet without a seam and the far map and the page's own
 * agree.
 */
import { describe, expect, test } from "bun:test";

import { sketchBox, workMap } from "@sequoia-leaf/land";

import { testCountry } from "../../test/country.ts";

describe("a sketched block", () => {
  test("is, texel for texel, the town's far map at its grain over the box it covers", () => {
    const region = testCountry();
    const whole = workMap(region.land, region.layout, "town");
    const { x0, y0, tiles, side } = whole.shape;
    // A box of the map with a town in it and its rivers and roads round it.
    const [i0, j0, n] = [216, 216, 80];
    const box = sketchBox(region.land, region.layout, {
      side: n + 2,
      tiles,
      x0: x0 + (i0 - 1) * tiles,
      y0: y0 + (j0 - 1) * tiles,
    });
    for (let y = 0; y < n + 2; y++) box.read(y);
    box.light(0, n + 2);
    box.over();
    const differ: string[] = [];
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++)
        if (box.texels[(j + 1) * (n + 2) + i + 1] !== whole.texels[(j0 + j) * side + i0 + i]) differ.push(`${i},${j}`);
    expect(differ.slice(0, 5)).toEqual([]);
  });
});

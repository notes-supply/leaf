import { describe, expect, test } from "bun:test";

import { SIZE } from "@sequoia-leaf/world";

import { boundCorner, countryRests, keptStep, mapFar, natural, ZOOM } from "./zoom.ts";

describe("the country's one ladder", () => {
  const far = mapFar(1600, 940);
  const rests = countryRests(far, 8);

  test("close in, no rest is more than a quarter from the next, from the closest out to a screen pixel a yard's", () => {
    const near = rests.filter((z) => z >= 1);
    for (let i = 1; i < near.length; i++)
      expect(((near[i] ?? 0) - (near[i - 1] ?? 0)) / (near[i] ?? 1)).toBeLessThanOrEqual(0.25);
    expect(near.at(-1)).toBe(8);
  });

  test("further out a rest at each power of two and three quarters of it, from the plan's 8 to the whole country", () => {
    expect(far.slice(0, 7)).toEqual([8, 6, 4, 3, 2, 1.5, 1]);
    expect(far.at(-1)).toBe(940 / SIZE);
    expect(rests[0]).toBe(940 / SIZE / 16);
    for (let i = 1; i < rests.length; i++) expect(rests[i] ?? 0).toBeGreaterThan(rests[i - 1] ?? 0);
  });
});

/**
 * The world's rest on a screen `w` by `h` (CSS pixels at 1 a device pixel), the interface covering `top`, `bottom`
 * and `right` of it: its box on the screen, as the camera puts it (`mapFar`, `boundCorner`), and the free area's.
 */
const rest = (w: number, h: number, inset: { top: number; bottom: number; right: number }) => {
  const free = { x0: 0, y0: inset.top, x1: w - inset.right, y1: h - inset.bottom };
  const px = mapFar(free.x1 - free.x0, free.y1 - free.y0).at(-1) ?? 0;
  // The yard's pixels to a screen pixel, the world in them, the camera's corner, at the middle to begin with.
  const [k, world] = [16 / px, SIZE * 16];
  const x = boundCorner(world / 2 - (w * k) / 2, 0, world, w * k, 0, inset.right * k);
  const y = boundCorner(world / 2 - (h * k) / 2, 0, world, h * k, inset.top * k, inset.bottom * k);
  return { world: { x0: -x / k, y0: -y / k, x1: (world - x) / k, y1: (world - y) / k }, free };
};

describe("the world at the furthest zoom", () => {
  test("on a tall screen, between the status line and a card at the foot: as wide as the free area, in its middle", () => {
    const { world, free } = rest(412, 915, { top: 90, bottom: 315, right: 0 });
    expect(world.x1 - world.x0).toBeCloseTo(free.x1 - free.x0);
    expect((world.y0 + world.y1) / 2).toBeCloseTo((free.y0 + free.y1) / 2);
    expect(world.y0).toBeGreaterThanOrEqual(free.y0 - 1e-6);
    expect(world.y1).toBeLessThanOrEqual(free.y1 + 1e-6);
  });

  test("on a wide screen, beside a card on the right: as tall as the free area, in its middle, none of it under the card", () => {
    const { world, free } = rest(1440, 900, { top: 60, bottom: 0, right: 310 });
    expect(world.y1 - world.y0).toBeCloseTo(free.y1 - free.y0);
    expect((world.x0 + world.x1) / 2).toBeCloseTo((free.x0 + free.x1) / 2);
    expect((world.y0 + world.y1) / 2).toBeCloseTo((free.y0 + free.y1) / 2);
    expect(world.x1).toBeLessThanOrEqual(free.x1 + 1e-6);
  });
});

describe("a card opening or closing beside the map", () => {
  test("a view of the whole world stays on the whole world, and a nearer view keeps its rest", () => {
    // 800 by 1000, a 300-pixel card beside the map: the free area narrows and the ladder gains rungs further out.
    const base = natural(800, 1000);
    const ladder = (free: number): number[] => countryRests(mapFar(free, 940), base + ZOOM.in);
    const [shut, open] = [ladder(800), ladder(492)];
    const [atShut, atOpen] = [shut.indexOf(base), open.indexOf(base)];
    expect(atOpen).toBeGreaterThan(atShut);
    expect(open[atOpen + keptStep(open, atOpen, shut[0] ?? 0)]).toBe(open[0]);
    expect(shut[atShut + keptStep(shut, atShut, open[0] ?? 0)]).toBe(shut[0]);
    // A rest past the whole world once the card closes goes to the whole world.
    expect(shut[atShut + keptStep(shut, atShut, open[1] ?? 0)]).toBe(shut[0]);
    const near = shut[atShut - 1] ?? 0;
    expect(open[atOpen + keptStep(open, atOpen, near)]).toBe(near);
  });
});

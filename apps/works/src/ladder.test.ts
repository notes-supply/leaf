import { describe, expect, test } from "bun:test";

import { mapShape, REGION } from "@sequoia-leaf/land";

import { Glide, GLIDE_MS } from "./glide.ts";
import {
  anchored,
  countryFar,
  DRIVING_STEP,
  drivingPx,
  FAR,
  type Gathered,
  pinchRung,
  RUNG_MS,
  rungOf,
  stepOf,
  tilePx,
  WHEEL_RUNG,
  wheelStep,
} from "./zoom.ts";

/** Every rung of the country's ladder, near to far, in screen pixels a tile: the near steps a screen of this size has, then the far rungs. */
const ladder = (near: readonly number[], cw: number, ch: number): number[] => [
  ...near.map((s) => tilePx(s, countryFar(cw, ch))),
  ...countryFar(cw, ch),
];

describe("the country's ladder", () => {
  test("its first far rung is the one a trap is driven on: 4 to 6 pixels a tile, whole, by the screen", () => {
    expect(drivingPx(1440, 900)).toBe(4);
    expect(drivingPx(1081, 2401)).toBe(5);
    expect(drivingPx(1920, 1080)).toBe(5);
    expect(drivingPx(2560, 1440)).toBe(6);
    expect(drivingPx(3840, 2160)).toBe(6);
    expect(drivingPx(640, 360)).toBe(4);
    for (const [cw, ch] of [
      [1440, 900],
      [2560, 1440],
      [1081, 2401],
    ] as const)
      expect(countryFar(cw, ch)[0]).toBe(drivingPx(cw, ch));
  });

  test("every rung is whole: a whole number of screen pixels a tile, or a tile a whole number of them; past the first, each half the one before", () => {
    for (const px of ladder([4, 3, 2, 1], 2560, 1440))
      expect(Number.isInteger(px) || Number.isInteger(1 / px)).toBe(true);
    const far = countryFar(2560, 1440);
    far.slice(2).forEach((px, i) => expect(px * 2).toBe(far[i + 1] ?? 0));
  });

  test("it goes out as far as the rung that shows the whole country on the screen, and no further", () => {
    expect(REGION).toBe(65_536);
    // 1440 by 900: the country 1,024 pixels across at a 64th. 2560 by 1440 and a phone (412 by 915 at 2.625): 2,048 at a 32nd.
    expect(countryFar(1440, 900)).toEqual([4, 2, 1, 1 / 2, 1 / 4, 1 / 8, 1 / 16, 1 / 32, 1 / 64]);
    expect(countryFar(2560, 1440)).toEqual([6, 2, 1, 1 / 2, 1 / 4, 1 / 8, 1 / 16, 1 / 32]);
    expect(countryFar(1081, 2402).at(-1)).toBe(1 / 32);
  });

  test("every rung it offers has land to draw: none further out than a pixel a texel of the country's far map", () => {
    const texel = mapShape("region", { x: 0, y: 0 }).tiles;
    for (const [cw, ch] of [
      [690, 900],
      [800, 600],
      [1081, 2401],
      [1440, 900],
      [2560, 1440],
      [3840, 2160],
    ] as const)
      for (const px of countryFar(cw, ch)) expect(px * texel).toBeGreaterThanOrEqual(1);
    // A screen too small for the whole country at a 64th stops there all the same, and is panned.
    expect(countryFar(690, 900).at(-1)).toBe(1 / texel);
  });

  test("the mark says yard, site, town or country by the rung", () => {
    expect([64, 16, 6, 4, 2, 1, 1 / 2, 1 / 4, 1 / 8, 1 / 64].map(rungOf)).toEqual([
      "yard",
      "yard",
      "site",
      "site",
      "site",
      "town",
      "town",
      "town",
      "country",
      "country",
    ]);
  });
});

describe("the step table", () => {
  test("near steps are the game's art with figures; far, a yard alone has its plan, the country its map with markers", () => {
    const far = countryFar(2560, 1440);
    expect(stepOf(3, far, true)).toEqual({ px: 48, ground: "art", markers: false });
    expect(stepOf(DRIVING_STEP, far, true)).toEqual({ px: 6, ground: "map", markers: true });
    expect(stepOf(-7, far, true)).toEqual({ px: 1 / 32, ground: "map", markers: true });
    expect(stepOf(0, FAR, false)).toEqual({ px: 8, ground: "plan", markers: false });
    expect(stepOf(-1, FAR, false)).toEqual({ px: 4, ground: "plan", markers: false });
  });
});

describe("the point under the pointer", () => {
  test("stays put from each rung to the next, in and out, wherever the pointer is", () => {
    const rungs = ladder([5, 4, 3, 2], 2560, 1440);
    const dpr = 1;
    for (const about of [
      { x: 0, y: 0 },
      { x: 1280, y: 720 },
      { x: 2559, y: 1439 },
      { x: 333.5, y: 1001.25 },
    ])
      rungs.forEach((px, i) => {
        const next = rungs[i + 1];
        if (next === undefined) return;
        // The yard's pixels to a CSS pixel at each rung (16 of them a tile), and a camera somewhere in the country.
        const [k0, k1] = [(dpr * 16) / px, (dpr * 16) / next];
        const cam = { x: 524_123.25, y: 519_876.5 };
        const under = { x: cam.x + about.x * k0, y: cam.y + about.y * k0 };
        for (const [a, b] of [
          [k0, k1],
          [k1, k0],
        ] as const) {
          const from = a === k0 ? cam : anchored(cam, k0, k1, about);
          const to = anchored(from, a, b, about);
          const at = { x: to.x + about.x * b, y: to.y + about.y * b };
          expect(at.x).toBeCloseTo(under.x, 6);
          expect(at.y).toBeCloseTo(under.y, 6);
        }
      });
  });

  test("stays put while the picture glides between two rungs: it is scaled about the pointer, from the old rung's size to its own", () => {
    const g = new Glide();
    const about = { x: 400, y: 300 };
    g.start(0, 2, 1, about);
    // The transform put before the picture's own: the pointer moved to the corner, scaled, moved back. A point at the pointer stays there.
    expect(g.css(0)).toBe("translate(400px, 300px) scale(2) translate(-400px, -300px) ");
    for (const t of [30, 75, 120]) {
      const s = g.size(t);
      expect(s).toBeGreaterThan(1);
      expect(s).toBeLessThan(2);
      expect(g.css(t)).toBe(`translate(400px, 300px) scale(${s}) translate(-400px, -300px) `);
    }
    expect(g.size(GLIDE_MS)).toBe(1);
    expect(g.moving(GLIDE_MS)).toBe(false);
    expect(g.css(GLIDE_MS)).toBe("");
  });

  test("a glide goes evenly in the ratio, quick at first and slowing, and never back", () => {
    const g = new Glide();
    g.start(0, 1, 8, { x: 0, y: 0 });
    const sizes = Array.from({ length: 16 }, (_, i) => g.size((i * GLIDE_MS) / 15));
    sizes.slice(1).forEach((s, i) => expect(s).toBeGreaterThanOrEqual(sizes[i] ?? 0));
    // Half way in time it is past half way in the ratio (the square root of 8).
    expect(g.size(GLIDE_MS / 2)).toBeGreaterThan(Math.SQRT2 * 2);
  });
});

/** A run of wheel events: each `[deltaY, deltaMode, at ms]`; the rungs taken, in order (out is below zero). */
function wheel(events: readonly (readonly [number, number, number])[]): number[] {
  let w: Gathered = { held: 0, at: -Infinity };
  const out: number[] = [];
  for (const [dy, mode, t] of events) {
    const step = wheelStep(w, dy, mode, t);
    w = step;
    if (step.rungs !== 0) out.push(step.rungs);
  }
  return out;
}

describe("the wheel", () => {
  test("a mouse wheel's turn is a rung, out or in", () => {
    expect(wheel([[3, 1, 0]])).toEqual([-1]);
    expect(wheel([[-3, 1, 0]])).toEqual([1]);
    expect(wheel([[100, 0, 0]])).toEqual([-1]);
    // Turned slowly, a rung each turn.
    expect(wheel(Array.from({ length: 5 }, (_, i) => [3, 1, i * 200] as const))).toEqual([-1, -1, -1, -1, -1]);
  });

  test("a trackpad's flood takes as many rungs as the hand moved, and no more", () => {
    // 200 small scrolls of 4 pixels over a second: 800 pixels, 8 rungs.
    const flood = Array.from({ length: 200 }, (_, i) => [4, 0, i * 5] as const);
    expect(wheel(flood)).toEqual(Array.from({ length: (200 * 4) / WHEEL_RUNG }, () => -1));
  });

  test("a fast flick takes a rung each RUNG_MS at most: no five rungs past where it was aimed", () => {
    // Twenty scrolls of 60 pixels in 160 milliseconds.
    const flick = Array.from({ length: 20 }, (_, i) => [60, 0, i * 8] as const);
    expect(wheel(flick).length).toBe(Math.floor(160 / RUNG_MS) + 1);
  });

  test("turning the other way starts again", () => {
    expect(
      wheel([
        [60, 0, 0],
        [-30, 0, 10],
        [-30, 0, 20],
        [-30, 0, 30],
        [-30, 0, 200],
      ]),
    ).toEqual([-1, 1]);
  });
});

describe("the pinch", () => {
  test("near, a rung each third the fingers spread, as a yard alone has it; far out, half a doubling", () => {
    expect(pinchRung(1)).toBe(1.3);
    expect(pinchRung(4)).toBe(1.3);
    expect(pinchRung(1 / 2)).toBe(Math.SQRT2);
    expect(pinchRung(1 / 1024)).toBe(Math.SQRT2);
  });
});

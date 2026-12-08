import { describe, expect, test } from "bun:test";

import { largeScreen, windowSize } from "./floor.ts";
import { keepZoom, parseScreen, type Screen, zoomKept } from "./yard.ts";
import {
  countryStep,
  DRIVING_STEP,
  drivingStep,
  FAR,
  farSteps,
  furthestNear,
  markSize,
  natural,
  tilePx,
  ZOOM,
  zoomFor,
} from "./zoom.ts";

/** The furthest a screen of this many device pixels lets the view be zoomed, out and in, in steps. */
function reach(cw: number, ch: number): { out: number; in: number } {
  const base = natural(cw, ch);
  return { out: zoomFor(base, -1000) - base, in: zoomFor(base, 1000) - base };
}

const back = (s: Screen): Screen => parseScreen(JSON.stringify(s));

describe("the zoom in the country", () => {
  test("a near step whose view the floor's window cannot hold is never stood at: out past it to the plan, back in to the nearest", () => {
    // Steps 2 and up hold; 1 does not. Zoomed out from 2, the plan (0); in from the plan, 2; with no plan steps, 2.
    expect(countryStep(3, 4, 2, 2)).toBe(3);
    expect(countryStep(1, 2, 2, 2)).toBe(0);
    expect(countryStep(1, 0, 2, 2)).toBe(2);
    expect(countryStep(1, 2, 0, 2)).toBe(2);
    expect(countryStep(0, 2, 2, 2)).toBe(0);
    expect(countryStep(-1, 0, 2, 2)).toBe(-1);
  });
});

describe("the zoom kept", () => {
  test("however far a screen lets the view be zoomed, the zoom comes back after a reload", () => {
    // A laptop, a sharp laptop, a 4K screen and a sharp 5K one, in device pixels.
    for (const [cw, ch] of [
      [1366, 768],
      [2880, 1800],
      [3840, 2160],
      [5120, 2880],
    ] as const) {
      const far = reach(cw, ch);
      for (const zoom of [far.out, far.in])
        expect(back({ taught: ["planks"], zoom, grades: {} })).toEqual({ taught: ["planks"], zoom, grades: {} });
    }
    // A 4K screen zooms out eleven steps, to one screen pixel for each of the yard's.
    expect(reach(3840, 2160).out).toBe(-11);
  });

  test("every screen zooms out to one screen pixel for each of the yard's, and no further", () => {
    // A phone, a laptop, a desktop, a wide desktop and an 8K screen, in device pixels.
    for (const [cw, ch] of [
      [1170, 2532],
      [1366, 768],
      [1920, 1080],
      [3440, 1440],
      [7680, 4320],
    ] as const)
      expect(zoomFor(natural(cw, ch), -1000)).toBe(1);
  });

  test("land a window does not show whole has the plan's steps past that: 8 and then 4 screen pixels to a tile", () => {
    expect(FAR).toEqual([8, 4]);
    // A laptop whose natural size is 4: four steps of the picture, then the plan's two.
    const base = natural(1366, 768);
    expect([0, -1, -2, -3, -4, -5, -6].map((steps) => tilePx(zoomFor(base, steps, 2)))).toEqual([
      64, 48, 32, 16, 8, 4, 4,
    ]);
    // With one step of the plan the view stops at 8; with none, at one screen pixel for each of the yard's.
    expect(tilePx(zoomFor(base, -1000, 1))).toBe(8);
    expect(tilePx(zoomFor(base, -1000, 0))).toBe(16);
    expect(tilePx(zoomFor(base, -1000, 9))).toBe(4);
  });

  test("the plan's steps are there only as far as it takes to show the whole yard clear of the interface", () => {
    // A yard of one plot, 16 tiles by 12, is whole in any window: no step of the plan.
    expect(farSteps(16, 12, 390, 600)).toBe(0);
    // A yard that owns all of the guild's land, 48 tiles by 36, is whole at 16 pixels a tile in a laptop's window.
    expect(farSteps(48, 36, 1280, 640)).toBe(0);
    // In a phone's width it is not, and is at 8.
    expect(farSteps(48, 36, 390, 600)).toBe(1);
    // A yard of 112 by 84 needs 8 pixels a tile in a wide window that is tall enough, and 4 in one that is not.
    expect(farSteps(112, 84, 1920, 900)).toBe(1);
    expect(farSteps(112, 84, 1280, 640)).toBe(2);
    expect(farSteps(112, 84, 390, 600)).toBe(2);
    // However large the land, there are no more than the two.
    expect(farSteps(1000, 1000, 390, 600)).toBe(2);
  });

  test("the zoom kept comes back for a step of the plan too", () => {
    const base = natural(390, 844);
    const out = zoomFor(base, -1000, 2) - base;
    expect(tilePx(base + out)).toBe(4);
    expect(back({ taught: [], zoom: out, grades: {} })).toEqual({ taught: [], zoom: out, grades: {} });
  });

  test("a trouble mark is its own size down to a third of the natural size, and grows further out", () => {
    // On a desktop the view used to stop at 2 screen pixels to one; on a wide one and on a phone, at 3.
    expect([6, 3, 2, 1].map((z) => markSize(6, z))).toEqual([1, 1, 1, 2]);
    expect([8, 3, 2, 1].map((z) => markSize(8, z))).toEqual([1, 1, 2, 3]);
    expect([7, 3, 2, 1].map((z) => markSize(7, z))).toEqual([1, 1, 2, 3]);
  });

  test("no screen is let zoom further than the record keeps, and nonsense is not kept", () => {
    // A screen far bigger than any there is: its natural size is 100.
    expect(reach(16_000, 17_600)).toEqual({ out: -ZOOM.out, in: ZOOM.in });
    expect(back({ taught: [], zoom: -ZOOM.out, grades: {} }).zoom).toBe(-ZOOM.out);
    for (const zoom of [-ZOOM.out - 1, ZOOM.in + 1, 1e9, Number.NaN])
      expect(back({ taught: [], zoom, grades: {} }).zoom).toBe(0);
    expect(parseScreen("not a screen")).toEqual({ taught: [], zoom: 0, grades: {} });
  });

  test("the plot borders toggle is kept when on and dropped otherwise", () => {
    expect(back({ taught: [], zoom: 0, grades: {}, borders: true })).toEqual({
      taught: [],
      zoom: 0,
      grades: {},
      borders: true,
    });
    expect(parseScreen(JSON.stringify({ taught: [], zoom: 0, grades: {}, borders: false }))).toEqual({
      taught: [],
      zoom: 0,
      grades: {},
    });
    expect(parseScreen(JSON.stringify({ taught: [], zoom: 0, grades: {}, borders: "yes" }))).toEqual({
      taught: [],
      zoom: 0,
      grades: {},
    });
  });

  test("the belt arrows' choice is kept, moving or still, and anything else is no choice", () => {
    for (const arrows of ["moving", "still"] as const)
      expect(back({ taught: [], zoom: 0, grades: {}, arrows })).toEqual({ taught: [], zoom: 0, grades: {}, arrows });
    for (const arrows of [true, "stopped", 0, null])
      expect(parseScreen(JSON.stringify({ taught: [], zoom: 0, grades: {}, arrows }))).toEqual({
        taught: [],
        zoom: 0,
        grades: {},
      });
  });
});

describe("the nearest views in the country", () => {
  test("the furthest out a near view goes fits half the floor's window each way, and one step further would not", () => {
    const win = { w: 2048, h: 2016 };
    // A 4K screen, a 1080p one, a sharp phone held upright, a small window: in device pixels.
    for (const [cw, ch, step] of [
      [3840, 2160, 4],
      [1920, 1080, 2],
      [1170, 2532, 3],
      [640, 480, 1],
    ] as const) {
      expect(furthestNear(cw, ch, win)).toBe(step);
      const fits = (z: number): boolean => Math.ceil(cw / z) <= win.w / 2 && Math.ceil(ch / z) <= win.h / 2;
      expect(fits(step)).toBe(true);
      if (step > 1) expect(fits(step - 1)).toBe(false);
    }
  });
});

describe("the step the trap is driven at", () => {
  const win = windowSize(2048);
  const SCREENS = {
    desktop: { w: 2560, h: 1440, dpr: 1 },
    laptop: { w: 1440, h: 900, dpr: 1 },
    phone: { w: 1082, h: 2402, dpr: 2.625 },
  } as const;

  test("goes by the trap's ground: open ground and lanes at a near step no further out than the floor's window holds, a road at the driving rung", () => {
    const steps = Object.values(SCREENS).map((s) =>
      (["off", "lane", "road"] as const).map((g) => drivingStep(g, s, win)),
    );
    // With the floor's window at 2,048 pixels open ground and lanes are at the furthest near step, a road at the driving rung (`ROAD_STEP`).
    expect(steps).toEqual([
      [3, 3, DRIVING_STEP],
      [2, 2, DRIVING_STEP],
      [3, 3, DRIVING_STEP],
    ]);
    // Given no road step, a road at the furthest near step.
    expect(drivingStep("road", SCREENS.desktop, win, null)).toBe(3);
  });

  test("a large screen's window (WebGL) holds step 2 on 2560 by 1440, where 2,048 holds only 3; a phone and a laptop keep 2,048", () => {
    expect(windowSize(4096, true)).toEqual({ w: 2560, h: 2496 });
    expect(windowSize(4096)).toEqual({ w: 2048, h: 2016 });
    expect(furthestNear(2560, 1440, windowSize(4096, true))).toBe(2);
    expect(furthestNear(2560, 1440, windowSize(4096))).toBe(3);
    expect([largeScreen(2560), largeScreen(1920), largeScreen(1440), largeScreen(412)]).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  test("on a window that holds more, the nearest step showing three seconds of the pace, and the trap never under 24 CSS pixels", () => {
    // A window of 2,816 holds step 2 on a 2560 screen: open ground 4.4 s across, a lane 2.9 s.
    const larger = { w: 2816, h: 2816 };
    expect(drivingStep("off", SCREENS.desktop, larger)).toBe(2);
    expect(drivingStep("lane", SCREENS.desktop, larger)).toBe(2);
    // With no window to hold it back, a lane at step 1 (5.7 s across); on a phone the trap's 24 CSS pixels keep step 2.
    const endless = { w: 1 << 14, h: 1 << 14 };
    expect(drivingStep("lane", SCREENS.desktop, endless)).toBe(1);
    expect(drivingStep("lane", SCREENS.phone, endless)).toBe(2);
  });
});

describe("the zoom a page opens at", () => {
  test("a yard's kept zoom opens as kept, whatever it is, with the country shut; the country's, kept by the gate, is apart", () => {
    // With the country shut no page opens by the gate (`arrival`): every page is the yard's.
    // A yard alone on the plan's steps at 2560 by 1440 (its own step 8): 8 and 4 pixels a tile, kept as -8 and -9;
    // on a phone of 1082 by 2402 (its own step 6), -6 and -7. And a yard zoomed in, and as the screen has it.
    for (const kept of [-9, -8, -7, -6, -1, 0, 3]) {
      const s = parseScreen(JSON.stringify({ zoom: kept }));
      expect(zoomKept(s, false)).toBe(kept);
    }
    // Zoomed out on the square, kept as the country's: the yard's is left as it was, and the other way round.
    const s = parseScreen(JSON.stringify({ zoom: -8 }));
    keepZoom(s, true, -11);
    expect([zoomKept(s, false), zoomKept(s, true)]).toEqual([-8, -11]);
    keepZoom(s, false, 2);
    expect([zoomKept(s, false), zoomKept(s, true)]).toEqual([2, -11]);
    // Both are kept on this device, read back as kept.
    const again = parseScreen(JSON.stringify(s));
    expect([zoomKept(again, false), zoomKept(again, true)]).toEqual([2, -11]);
    // By the gate before anything was kept there: the screen's own.
    expect(zoomKept(parseScreen(JSON.stringify({ zoom: -8 })), true)).toBe(0);
  });
});

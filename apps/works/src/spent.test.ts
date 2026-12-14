import { expect, test } from "bun:test";

import { FrameTally } from "@sequoia-leaf/kit/frame-report.ts";

import { OpeningGap, WorksWindow } from "./spent.ts";

test("a late opening callback that starts resting does not label the preceding gap as a rest", () => {
  const gap = new OpeningGap();
  gap.frame(100, undefined, false, false, false);
  gap.timers = 44;
  gap.frame(2690, { at: 100, parts: { floor: 363 } }, true, false, false);
  expect(gap.longest).toBe(2590);
  expect(gap.parts).toBe("after 2227, floor 363, full blur, timers 44");
});

test("only the longest gap keeps its own visibility, pace and timer count", () => {
  const gap = new OpeningGap();
  gap.frame(0, undefined, true, false, false);
  gap.timers = 8;
  gap.hidden = true;
  gap.frame(600, undefined, false, false, true);
  expect(gap.parts).toBe("rest hidden, timers 8");
  gap.frame(1300, undefined, false, false, true);
  gap.blurred = true;
  gap.timers = 5;
  gap.frame(1600, undefined, false, false, true);
  expect(gap.parts).toBe("full focused, timers 0");
});

test("switching to canvas drops the pending WebGL window and starts outside the trial", () => {
  const tally = new FrameTally();
  const w = new WorksWindow({ renderer: "warp", sprites: true, sheets: true });
  tally.show(true);
  tally.frame(0, true, null, w);
  w.begin(0);
  w.view(16, 0, 0, false);
  w.kept = true;
  tally.frame(250, true, true, w);
  tally.discard();
  w.useCanvas();
  expect(tally.take(300)).toBeNull();
  tally.frame(3250, true, null, w);
  w.begin(3250);
  w.view(32, 4, 0, false);
  tally.frame(3266, true, null, w);
  expect(tally.take(3266)).toMatchObject({
    frames: 1,
    worstGapMs: 16,
    slow: { 50: 0 },
    works: {
      renderer: "2d",
      sprites: false,
      sheets: false,
      kept: 0,
      still: { frames: 1, slow: 0 },
      parts: {},
      behind: 0,
    },
  });
});

test("only counted gaps charge their opening view, even across a window boundary", () => {
  const tally = new FrameTally();
  const paths = { renderer: "warp", sprites: true, sheets: false } as const;
  const w = new WorksWindow(paths);
  tally.show(true);
  tally.frame(0, true, null, w);
  w.begin(0);
  w.view(16, 0, 0, false);
  w.kept = true;
  w.add("standing", 10);
  tally.frame(80, true, true, w);
  w.begin(80);
  w.view(16, 3, 0, false);
  w.add("plan", 25);
  w.add("plan", 20);
  tally.frame(150, true, false, w);
  w.begin(150);
  w.view(16, 4, 0, true);
  tally.frame(200, true, true, w);
  w.begin(200);
  w.view(0.5, 6, 0, false);
  w.add("map programs", 70);
  expect(tally.take(210)?.works).toEqual({
    ...paths,
    px: 16,
    zoom: { frames: 1, slow: 0 },
    pan: { frames: 1, slow: 1 },
    still: { frames: 1, slow: 1 },
    wide: 0,
    kept: 1,
    parts: { after: 1, plan: 1 },
    worst: {
      ageMs: 0,
      activity: "still",
      px: 16,
      kept: true,
      behind: true,
      part: "after",
      ms: { standing: 10, after: 70 },
    },
    fenceSamples: 2,
    behind: 1,
    afterBehindMs: 70,
  });
  tally.frame(320, true, null, w);
  tally.frame(400, false, true, w);
  tally.frame(500, true, true, w);
  w.begin(500);
  w.view(0.5, 6, 0, false);
  w.add("standing", 45);
  tally.frame(570, true, null, w);
  expect(tally.take(570)?.works).toEqual({
    ...paths,
    px: 0.5,
    zoom: { frames: 1, slow: 1 },
    pan: { frames: 0, slow: 0 },
    still: { frames: 1, slow: 1 },
    wide: 0,
    kept: 0,
    parts: { "map programs": 1, standing: 1 },
    worst: {
      ageMs: 200,
      activity: "zoom",
      px: 0.5,
      kept: false,
      behind: null,
      part: "map programs",
      ms: { "map programs": 70, after: 50 },
    },
    fenceSamples: 0,
    behind: 0,
    afterBehindMs: 0,
  });
});

test("a stale frame timestamp carries the draw that ran into the next slow gap", () => {
  const w = new WorksWindow({ renderer: "hardware", sprites: false, sheets: false });
  w.begin(3000);
  w.view(16, 0, 0, false);
  w.add("floor layer", 34.8);
  w.add("floor check", 100.3);
  w.add("card floor", 20.1);
  w.count(8, false, false);
  expect(w.take().worst).toBeUndefined();
  w.begin(3008);
  w.view(16, 0, 0, false);
  w.add("before", 147);
  w.count(150, true, false);
  expect(w.take().worst).toMatchObject({
    ageMs: 8,
    part: "before",
    ms: { before: 147, after: 3 },
    previous: { "floor layer": 35, "floor check": 100, "card floor": 20 },
  });
  w.begin(3158);
  w.add("plan", 95);
  w.count(16, false, null);
  // An uncounted pause separates this draw from the next one.
  w.begin(6000);
  w.count(160, true, false);
  expect(w.take().worst?.previous).toBeUndefined();
});

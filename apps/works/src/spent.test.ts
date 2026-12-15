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
  w.reached("standing", 10);
  tally.frame(80, true, true, w);
  w.begin(80);
  w.view(16, 3, 0, false);
  w.reached("plan", 105);
  w.reached("plan", 125);
  tally.frame(150, true, false, w);
  w.begin(150);
  w.view(16, 4, 0, true);
  tally.frame(200, true, true, w);
  w.begin(200);
  w.view(0.5, 6, 0, false);
  w.reached("map programs", 270);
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
      timers: { count: 0, quietMs: 80 },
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
  w.reached("standing", 545);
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
      timers: { count: 0, quietMs: 120 },
    },
    fenceSamples: 0,
    behind: 0,
    afterBehindMs: 0,
  });
});

test("the worst gap distinguishes missing frames from missing timer callbacks, even after a minute", () => {
  const w = new WorksWindow({ renderer: "hardware", sprites: false, sheets: false });
  for (let ms = 50; ms <= 60_000; ms += 50) w.timer(ms);
  w.begin(60_010);
  for (let ms = 60_050; ms <= 60_400; ms += 50) w.timer(ms);
  w.count(400, true, false);
  w.begin(60_410);
  w.count(350, true, false);
  expect(w.take().worst?.timers).toEqual({ count: 8, firstMs: 40, lastMs: 390, quietMs: 50 });
  w.begin(60_760);
  w.count(1067, true, false);
  expect(w.take().worst?.timers).toEqual({ count: 0, quietMs: 1067 });
});

test("only callbacks between frame timestamps count, including a partial stall and a late animation callback", () => {
  const w = new WorksWindow({ renderer: "hardware", sprites: false, sheets: false });
  w.begin(100);
  for (const ms of [125, 175, 450, 520]) w.timer(ms);
  w.count(400, true, false);
  expect(w.take().worst?.timers).toEqual({ count: 3, firstMs: 25, lastMs: 350, quietMs: 275 });
  w.begin(500);
  w.count(120, true, false);
  expect(w.take().worst?.timers).toEqual({ count: 1, firstMs: 20, lastMs: 20, quietMs: 100 });
});

test("a late callback separates the wait from pacing, recovery, resizing and drawing", () => {
  const w = new WorksWindow({ renderer: "hardware", sprites: false, sheets: false });
  w.begin(100, 430);
  w.reached("pace", 435);
  w.reached("recover", 437);
  w.reached("resize", 462);
  w.reached("before", 465);
  w.reached("card begin", 475);
  w.count(380, true, true);
  expect(w.take().worst).toMatchObject({
    part: "delivery",
    ms: { delivery: 330, pace: 5, recover: 2, resize: 25, before: 3, "card begin": 10, after: 5 },
  });
});

test("a read across a frame stamp and input after it only charge the time they occupy in each gap", () => {
  const w = new WorksWindow({ renderer: "hardware", sprites: false, sheets: false });
  w.begin(100);
  w.reached("page", 105);
  w.between("map textures", 110, 150);
  w.between("yard read", 155, 425);
  w.between("input", 430, 445);
  w.count(80, true, false);
  expect(w.take().worst?.ms).toEqual({ page: 5, "map textures": 40, "yard read": 25, after: 10 });
  w.begin(180, 455);
  w.reached("yard tick", 460);
  w.count(300, true, false);
  const worst = w.take().worst;
  expect(worst?.part).toBe("yard read");
  expect(worst?.ms).toEqual({ delivery: 15, "yard read": 245, input: 15, "yard tick": 5, after: 20 });
  expect(worst?.previous).toBeUndefined();
  w.begin(480, 545);
  w.count(70, true, false);
  expect(w.take().worst?.ms).toEqual({ delivery: 65, after: 5 });
});

test("a stale frame timestamp carries the draw that ran into the next slow gap", () => {
  const w = new WorksWindow({ renderer: "hardware", sprites: false, sheets: false });
  w.begin(3000);
  w.view(16, 0, 0, false);
  w.reached("floor layer", 3034.8);
  w.reached("floor check", 3135.1);
  w.reached("card floor", 3155.2);
  w.count(8, false, false);
  expect(w.take().worst).toBeUndefined();
  w.begin(3008, 3155.2);
  w.view(16, 0, 0, false);
  w.count(150, true, false);
  expect(w.take().worst).toMatchObject({
    ageMs: 8,
    part: "floor check",
    ms: { "floor layer": 27, "floor check": 100, "card floor": 20, after: 3 },
    previous: { "floor layer": 35, "floor check": 100, "card floor": 20 },
  });
  w.begin(3158);
  w.reached("plan", 3253);
  w.count(16, false, null);
  // An uncounted pause separates this draw from the next one.
  w.begin(6000);
  w.count(160, true, false);
  expect(w.take().worst?.previous).toBeUndefined();
});

test("a late draw, its tail, other frames and timers are charged only inside each gap", () => {
  const w = new WorksWindow({ renderer: "hardware", sprites: false, sheets: false });
  w.begin(0, 15);
  w.reached("pace", 16);
  w.reached("layout", 65);
  w.reached("finish", 78);
  w.between("rides", 80, 80);
  w.between("other frame", 81, 87);
  w.between("card hover", 90, 112);
  w.between("live ping", 113, 114);
  w.count(100, true, true);
  expect(w.take().worst).toMatchObject({
    ms: { delivery: 15, pace: 1, layout: 49, finish: 13, "other frame": 6, "card hover": 10, after: 6 },
    timers: { count: 0, ran: { rides: 1, "card hover": 1 } },
  });
  w.begin(100, 140);
  w.reached("pace", 141);
  w.count(60, true, false);
  expect(w.take().worst).toMatchObject({
    ms: { delivery: 27, "card hover": 12, "live ping": 1, pace: 1, after: 19 },
    timers: { count: 0, ran: { "live ping": 1 } },
  });
});

import { describe, expect, test } from "bun:test";

import { FrameTally } from "./frame-report.ts";

/** Time only moves when a frame, a focus change or visibility tells the watch it did. */
function clock() {
  const tally = new FrameTally();
  let now = 0;
  tally.show(true);
  tally.focus(now, true);
  tally.frame(now, true);
  return {
    tally,
    frame: (ms: number, fullRate = true) => {
      now += ms;
      return tally.frame(now, fullRate);
    },
    focus: (ms: number, focused: boolean) => {
      now += ms;
      tally.focus(now, focused);
    },
    take: () => tally.take(now),
  };
}

function long(startTime: number, duration: number, file = "frame.js", kind = "long-animation-frame"): PerformanceEntry {
  const entry = {
    name: kind,
    entryType: kind,
    startTime,
    duration,
    toJSON: () => ({}),
    scripts: [
      {
        sourceURL: "https://leaf.example/short.js",
        sourceFunctionName: "short",
        duration: 4,
        forcedStyleAndLayoutDuration: 0,
      },
      {
        sourceURL: `https://leaf.example/play/works/${file}?secret=one#two`,
        sourceFunctionName: "draw",
        sourceCharPosition: 48_211,
        invokerType: "user-callback",
        duration: duration - 10,
        forcedStyleAndLayoutDuration: 15,
        invoker: "a selector that should stay here",
      },
    ],
  };
  return entry;
}

describe("the frame tally", () => {
  test("does not cross hidden time, the first frame after show, rests or a stopped loop", () => {
    const { tally, frame, take } = clock();
    frame(16);
    tally.show(false);
    frame(10_000);
    tally.show(true);
    frame(400);
    frame(16);
    frame(200, false);
    frame(200, false);
    frame(800);
    frame(16);
    tally.pause();
    frame(3_000);
    frame(16);
    expect(take()).toMatchObject({ watchedSeconds: 0.064, frames: 4, worstGapMs: 16, slow: { 50: 0 } });
    expect(take()).toBeNull();
  });

  test("starts again after a gap too long to be a stall, as when the machine slept", () => {
    const { frame, take } = clock();
    frame(16);
    frame(30_001);
    frame(16);
    frame(30_000);
    expect(take()).toMatchObject({ watchedSeconds: 30.032, frames: 3, worstGapMs: 30_000, slow: { 1000: 1 } });
  });

  test("counts cumulative buckets strictly above their limits and reads a median from ordinary gaps", () => {
    const slow = clock();
    const gaps = [16, 50, 51, 100, 101, 250, 251, 500, 501, 1000, 1001];
    for (const gap of gaps) slow.frame(gap);
    expect(slow.take()).toMatchObject({
      watchedSeconds: gaps.reduce((a, b) => a + b) / 1000,
      frames: gaps.length,
      slow: { 50: 9, 100: 7, 250: 5, 500: 3, 1000: 1 },
      worstGapMs: 1001,
      refreshHz: null,
    });

    const fast = clock();
    for (let n = 0; n < 120; n++) fast.frame(1000 / 120);
    fast.frame(300);
    expect(fast.take()).toMatchObject({ refreshHz: 120, slow: { 250: 1 } });
  });

  test("weights focus by watched time, including a blur or focus between frames", () => {
    const { focus, frame, take } = clock();
    frame(16);
    focus(8, false);
    frame(8);
    expect(take()).toMatchObject({ focused: true });
    frame(16);
    focus(15, true);
    frame(1);
    expect(take()).toMatchObject({ focused: false });
  });

  test("sends slow windows after a minute, quiet windows after ten, and a partial window only once on hide", () => {
    const { tally, frame, take } = clock();
    expect(frame(101)).toBe(false);
    for (let n = 0; n < 1196; n++) frame(50);
    expect(frame(50)).toBe(false);
    expect(frame(49)).toBe(true);
    expect(take()?.slow[100]).toBe(1);

    for (let n = 0; n < 11_998; n++) frame(50);
    expect(frame(50)).toBe(false);
    expect(frame(50)).toBe(true);
    expect(take()).toMatchObject({ watchedSeconds: 600, slow: { 100: 0 } });

    expect(frame(300)).toBe(false);
    tally.show(false);
    expect(take()?.slow[250]).toBe(1);
    expect(take()).toBeNull();
  });

  test("keeps an entry still running when a report was taken, and drops one that ended before it", () => {
    const { tally, frame, take } = clock();
    frame(50);
    frame(50);
    take();
    tally.observe(long(10, 60), 1000);
    tally.observe(long(90, 300), 1000);
    frame(16);
    expect(take()?.longEntries.map((entry) => entry.durationMs)).toEqual([300]);
  });

  test("keeps the three longest entries from active time and the longest script in each", () => {
    const { tally, frame, take } = clock();
    tally.observe(long(0, 800), 1000);
    for (const duration of [100, 220, 180, 310, 160]) tally.observe(long(8, duration), 1000);
    tally.observe(long(900, 400), 1000);
    frame(330);
    tally.pause();
    tally.observe(long(1000, 850), 2000);
    expect(take()?.longEntries).toEqual(
      [310, 220, 180].map((durationMs) => ({
        durationMs,
        script: {
          file: "works/frame.js",
          functionName: "draw",
          charPosition: 48_211,
          invokerType: "user-callback",
          durationMs: durationMs - 10,
          forcedLayoutMs: 15,
        },
      })),
    );
    frame(16);
    frame(300);
    tally.observe(long(350, 300, "task.js", "longtask"), 1000);
    expect(take()?.longEntries).toEqual([{ durationMs: 300, script: null }]);
  });
});

test("resolution drops only after two consecutive focused windows below refresh", () => {
  const tally = new FrameTally();
  tally.show(true);
  tally.focus(0, true);
  let at = 0;
  const sample = (frames: number, ms: number): number => {
    let drops = 0;
    for (let i = 0; i < frames; i++) {
      at += ms;
      tally.frame(at, true);
      if (tally.shortfall(at)) drops++;
    }
    return drops;
  };
  expect(sample(180, 1000 / 60)).toBe(0);
  expect(sample(1, 300)).toBe(0);
  expect(sample(240, 1000 / 60)).toBe(0);
  expect(sample(180, 1000 / 30)).toBe(1);
  tally.focus(at, false);
  expect(sample(300, 1000 / 30)).toBe(0);
  // A new full-rate stretch can be on a different monitor.
  tally.take(at);
  tally.pause();
  tally.focus(at, true);
  expect(sample(270, 1000 / 30)).toBe(0);
});

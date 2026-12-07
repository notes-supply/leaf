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

/** A tally watching a focused page; `run` gives it frames `ms` apart, the card behind as each began or not, and counts the lowerings. */
function watching() {
  const tally = new FrameTally();
  tally.show(true);
  tally.focus(0, true);
  let at = 0;
  tally.frame(at, true);
  const run = (
    frames: number,
    ms: number | ((k: number) => number),
    behind: boolean | null | ((k: number) => boolean | null),
  ): number => {
    let lowered = 0;
    for (let k = 0; k < frames; k++) {
      at += typeof ms === "number" ? ms : ms(k);
      tally.frame(at, true, typeof behind === "function" ? behind(k) : behind);
      if (tally.shortfall(at)) lowered++;
    }
    return lowered;
  };
  return { tally, run, at: () => at };
}

/**
 * The picture's resolution is lowered only when the card is what frames waited on (`FrameTally.shortfall`):
 * frames short of the screen's pace for two windows running, with the card behind as most of them began.
 */
describe("the resolution lowered", () => {
  const SCREEN = 1000 / 60;

  test("never for frames long for the page's own work or the browser's, every one of them, with the card done", () => {
    const { run } = watching();
    // The screen's pace first, so the screen's refresh is known; then twenty seconds at half of it, the card drawn each time.
    expect(run(120, SCREEN, false)).toBe(0);
    expect(run(600, 2 * SCREEN, false)).toBe(0);
  });

  test("never for collections: a long frame now and then, the card done", () => {
    const { run } = watching();
    // A collection of 60 to 200 ms every half second, for twenty seconds.
    expect(run(1200, (k) => (k % 30 === 29 ? 60 + (k % 7) * 20 : SCREEN), false)).toBe(0);
  });

  test("never in the opening: four seconds slow as a page opens and paints ahead, the card behind only as its pictures go up", () => {
    const { run } = watching();
    // As measured at 2560 by 1440 and 144 a second, its first two windows at 104 and 137 frames a second
    // against the screen's 167: every other frame at the screen's pace, the rest late.
    expect(
      run(
        80,
        (k) => (k % 2 === 0 ? SCREEN : 2.2 * SCREEN),
        (k) => k % 2 === 1,
      ),
    ).toBe(0);
    expect(run(100, (k) => (k % 2 === 0 ? SCREEN : 1.6 * SCREEN), false)).toBe(0);
    expect(run(600, SCREEN, false)).toBe(0);
  });

  test("once, when the card was behind as most frames began, two windows running after the opening", () => {
    const { run } = watching();
    // Windows end every two seconds or so: the opening's at 2 s, then 4, 6, 8.
    expect(run(120, SCREEN, false)).toBe(0);
    // At half the screen's pace, the card behind each time: the opening window passes, the window at 4 s is
    // short, and the one at 6 s lowers it; at 8 s it is short again, and once is all until 10 s.
    expect(run(60, 2 * SCREEN, true)).toBe(0);
    expect(run(140, 2 * SCREEN, true)).toBe(1);
  });

  test("never when the card was behind as fewer than half the frames began, or the screen's pace was kept", () => {
    const { run } = watching();
    expect(run(120, SCREEN, false)).toBe(0);
    expect(run(600, 2 * SCREEN, (k) => k % 3 === 0)).toBe(0);
    // The card behind, and the frames still at the screen's pace: nothing to gain.
    expect(run(1200, SCREEN, true)).toBe(0);
  });

  test("never where the card's state is seldom told: frames copying up the floor painted ahead", () => {
    const { run } = watching();
    expect(run(120, SCREEN, false)).toBe(0);
    // Slow, and the card behind each time it is told: but told for one frame in five, the rest after a copy.
    expect(run(600, 2 * SCREEN, (k) => (k % 5 === 0 ? true : null))).toBe(0);
  });

  test("never where the card's state cannot be told: the 2D painter", () => {
    const { run } = watching();
    expect(run(120, SCREEN, null)).toBe(0);
    expect(run(600, 2 * SCREEN, null)).toBe(0);
  });

  test("never for resting frames, without the focus, nor in the window after either", () => {
    const { tally, run, at } = watching();
    expect(run(120, SCREEN, false)).toBe(0);
    // Resting: frames at a twentieth of a second, not counted.
    for (let k = 1; k <= 200; k++) tally.frame(at() + k * 50, false, true);
    expect(run(1, 10_000, true)).toBe(0);
    // Without the focus, the card behind and the frames slow: nothing.
    tally.focus(at(), false);
    expect(run(600, 2 * SCREEN, true)).toBe(0);
    // The focus back: its first window, two seconds from its first frame, is an opening; the next is
    // short, at 4 s; only the one after, at 6 s, lowers it.
    tally.focus(at(), true);
    expect(run(150, 2 * SCREEN, true)).toBe(0);
    expect(run(90, 2 * SCREEN, true)).toBe(1);
  });
});

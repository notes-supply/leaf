/**
 * Work done in steps: a generator that yields between steps (a machine's poses, a redwood, a chunk
 * of ground). On the page it runs a few milliseconds at a time, the browser given a turn between
 * (`inSteps`), so that opening the yard is never one long task; a test or a sheet runs it at once
 * (`atOnce`).
 */
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

/** How long a run of steps may take before the browser is given a turn, in milliseconds. */
const SLICE_MS = 4;

/** Every step, one after another: what the steps make. */
export function atOnce<T>(steps: Generator<void, T>): T {
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
  }
}

/**
 * Every step, a few milliseconds of them at a time, with the browser given a turn between (a message
 * to itself, which no timer's least wait holds back). Nothing more is run once `sc` has closed.
 */
export function inSteps<T>(
  steps: Generator<void, T>,
  sc: Scope,
  timed?: (from: number, to: number) => void,
  period = 0,
): Promise<T> {
  const turn = new MessageChannel();
  sc.hold(() => turn.port1.close());
  return new Promise((done, failed) => {
    const more = () => turn.port2.postMessage(0);
    const run = (): void => {
      const start = performance.now();
      try {
        const until = start + SLICE_MS;
        for (let next = steps.next(); ; next = steps.next()) {
          if (next.done) {
            turn.port1.close();
            done(next.value);
            return;
          }
          if (performance.now() >= until) break;
        }
        const wait = start + period - performance.now();
        if (wait > 0) sc.after(wait, more, "next turn");
        else more();
      } catch (error) {
        failed(error);
      } finally {
        timed?.(start, performance.now());
      }
    };
    sc.on(turn.port1, "message", run);
    turn.port1.start();
    run();
  });
}

/** Gives the browser a turn: what is waiting (input, a frame, the town's own work) goes first. */
export const aTurn = (sc: Scope): Promise<void> =>
  new Promise((done) => {
    sc.after(0, done, "next turn");
  });

/** How long a frame may spend making the rows of a long list, in milliseconds. */
const ROWS_MS = 2;

/**
 * Makes the rows of a long list in order: as many as fit `ROWS_MS` now, and the rest the same way at
 * each frame after, until done (`done` is told) or `sc` closes. The first rows are there at once, as before.
 */
export function inFrames(sc: Scope, tasks: readonly (() => void)[], done?: () => void): void {
  const at = { next: 0 };
  const run = (): void => {
    const until = performance.now() + ROWS_MS;
    while (at.next < tasks.length) {
      tasks[at.next++]?.();
      if (performance.now() >= until) break;
    }
    if (at.next < tasks.length) sc.frame(run);
    else done?.();
  };
  run();
}

/**
 * Holds a row's place, before it is made, at the height it will have (`h`, in pixels, as the row it
 * stands for last measured), so that a panel scrolled down keeps its offset and nothing under it
 * moves while the rows above are made.
 */
export function placeOf(h: number, className = ""): HTMLElement {
  const place = document.createElement("div");
  place.className = className;
  place.setAttribute("aria-hidden", "true");
  // Not shrunk by a column that is short of room, as an empty box in a flex column would be.
  place.style.cssText = `height:${h}px;min-height:${h}px;flex-shrink:0;box-sizing:border-box;visibility:hidden`;
  return place;
}

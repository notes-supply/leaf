/**
 * A game's frames, paced by whether the member is at the page. While they are (its window is theirs
 * and they touched it in the last two minutes, or the pointer moved over it a moment ago) a frame is
 * drawn every time the screen shows one. While they are not (another program has the window, as
 * when they play Minecraft beside it, or nobody has touched it for two minutes) a frame comes
 * `REST_FPS` times a second: the game still moves, at a share of the work, and leaves the computer
 * to what the member is doing. A press, a key, the wheel, the pointer or the window coming back
 * wakes it at once. A game may say the member watches something of their own going on it (`watch`:
 * the Works' drive they set off): with the window theirs they are at the page, touched or not; with
 * another program's, the rest is as it always is. While the page is hidden the browser draws no frames at all.
 */

import { pauseFrameWatch, watchFrame } from "./frame-report.ts";
import type { Release, Scope } from "./scope.ts";

/** Frames a second while the member is not at the page: two for each of the Works' ten ticks a second. */
export const REST_FPS = 20;
/** Untouched this long, in milliseconds, the member has left the page, though its window is theirs. */
export const IDLE_MS = 120_000;
/** A pointer moved over the page this long ago, in milliseconds, keeps it awake in a window not the member's. */
export const HOVER_MS = 2000;
/** The longest step a frame is given while awake, in seconds, so that a stall is not a jump. */
const STEP_MOST = 0.05;
/** How much sooner than a rest's length the next frame is asked for, so that it is the screen's next after one. */
const EARLY_MS = 8;

/** The frame gaps the screen's frame time is read from, the last so many; and how often it is read from them again. */
const GAPS = 64;
const REREAD = 16;

/**
 * The screen's frame time, in milliseconds, read from the gaps between a loop's frames at full rate:
 * the fast tenth of the last `GAPS` (a frame run long, or a rest, does not slow it). What a frame's
 * work may take a share of: 16.7 at 60 frames a second, 6.9 at 144.
 */
export class ScreenPace {
  readonly #gaps = new Float64Array(GAPS);
  #told = 0;
  #last = -1;
  #frame = 1000 / 60;

  /** A frame began at `t`: at full rate, its gap from the last counts; a resting one's does not, and the next counts from it. */
  frame(t: number, fullRate: boolean): void {
    const gap = t - this.#last;
    this.#last = t;
    if (!fullRate || gap <= 0 || gap > 1000) return;
    this.#gaps[this.#told % GAPS] = gap;
    this.#told++;
    if (this.#told % REREAD !== 0 && this.#told >= REREAD) return;
    const told = this.#gaps.slice(0, Math.min(GAPS, this.#told)).toSorted();
    this.#frame = told[Math.floor(told.length / 10)] ?? this.#frame;
  }

  get frameMs(): number {
    return this.#frame;
  }
}

/** The page's screen, as its paced loop's frames read it (`paced`). */
const screen = new ScreenPace();
/** The screen's frame time, in milliseconds, as the page's frames read it. */
export const screenFrameMs = (): number => screen.frameMs;

/**
 * How much of a frame what is made ahead may take: one budget for the page, shared in a frame by
 * whoever makes ahead in it, in turn (the floor's chunks painted ahead and put on the card, the far
 * map's pictures and names). From the frame's beginning, its own drawing and what is made ahead end by
 * `AHEAD_SHARE` of the screen's frame time, and by `AHEAD_MOST` milliseconds: 8 at 60 frames a second,
 * 3.5 at 144. A frame that ran long makes nothing ahead, but for what each says it must.
 */
const AHEAD_SHARE = 0.5;
const AHEAD_MOST = 8;

/** When a frame that began at `began` (the page's clock) stops making things ahead, on a screen whose frames come every `frame` milliseconds. */
export const aheadUntil = (began: number, frame = screen.frameMs): number =>
  began + Math.min(AHEAD_MOST, AHEAD_SHARE * frame);

/** What says whether the member is at the page. */
export interface Attention {
  /** When the member last touched the page: a press, a key, the wheel or the pointer moving over it. */
  readonly touched: number;
  /** Whether the page's window is theirs. */
  readonly focused: boolean;
  /** Whether they watch something of their own going on the page, as the game says (`Loop.watch`). */
  readonly watching?: boolean;
}

/** Whether the member is at the page at `now`: touched lately, or watching what they set going in a window that is theirs. */
export const isAt = (now: number, a: Attention): boolean =>
  (a.focused && a.watching === true) || now - a.touched < (a.focused ? IDLE_MS : HOVER_MS);

/** What a loop hears and reads: the page's window and clock, unless a test gives its own. */
export interface Watched {
  readonly target: EventTarget;
  readonly focused: () => boolean;
  readonly now: () => number;
}

const page = (): Watched => ({ target: window, focused: () => document.hasFocus(), now: () => performance.now() });

/** Nothing of the member's own going on the page to watch: until a game says (`Loop.watch`). */
const unwatched = (): boolean => false;

/** What the member does that says they are at the page; and the window coming back, heard on the window alone. */
const TOUCHES = ["pointerdown", "pointermove", "keydown", "wheel"] as const;

export interface Loop {
  /** Starts it, or, resting, has its next frame drawn at once: the member is at the page. */
  wake(): void;
  /** Asks for no more frames until it is woken. A touch does not wake a loop that was stopped. */
  stop(): void;
  /** What says the member watches something of their own going on the page, asked each frame (`isAt`). */
  watch(watching: () => boolean): void;
}

/**
 * Runs `frame` with the time, the step since the last frame in seconds, and whether the page is resting, as the header
 * says, from `wake` until `stop` or until `sc` closes. The next frame is asked for before this one
 * runs: a fault in one is told to the console and the game goes on.
 */
export function paced(
  sc: Scope,
  frame: (now: number, dt: number, resting: boolean) => void,
  at: Watched = page(),
): Loop {
  let touched = at.now();
  let last = 0;
  let on = false;
  let resting = false;
  let next: Release | null = null;
  let watching = unwatched;

  function drawNext(): void {
    next?.();
    resting = false;
    next = sc.frame(run);
  }
  function ask(): void {
    const t = at.now();
    resting = !isAt(t, { touched, focused: at.focused(), watching: watching() });
    if (!resting) next = sc.frame(run);
    else next = sc.after(Math.max(0, 1000 / REST_FPS - (t - last) - EARLY_MS), () => (next = sc.frame(run)));
  }
  function run(t: number): void {
    const fullRate = !resting;
    const dt = Math.min(resting ? 1.5 / REST_FPS : STEP_MOST, Math.max(0, (t - last) / 1000));
    last = t;
    ask();
    screen.frame(t, fullRate);
    watchFrame(t, fullRate && !resting);
    frame(t, dt, resting);
  }
  const touch = (): void => {
    touched = at.now();
    if (on && resting) drawNext();
  };
  for (const kind of TOUCHES) sc.on(at.target, kind, touch, { capture: true, passive: true });
  // Not on the way down: a thing in the page taking the focus is not the window coming back.
  sc.on(at.target, "focus", touch);

  return {
    wake() {
      touched = at.now();
      if (on && !resting) return;
      if (!on) last = touched;
      on = true;
      drawNext();
    },
    stop() {
      pauseFrameWatch();
      on = false;
      next?.();
      next = null;
    },
    watch(w) {
      watching = w;
    },
  };
}

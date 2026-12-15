import { pauseFrameWatch, watchFrame } from "./frame-report.ts";
import type { Release, Scope } from "./scope.ts";

export const REST_FPS = 20;
export const IDLE_MS = 120_000;
export const HOVER_MS = 2000;
// In seconds.
const STEP_MOST = 0.05;
const EARLY_MS = 8;

const GAPS = 64;
const REREAD = 16;

export class ScreenPace {
  readonly #gaps = new Float64Array(GAPS);
  #told = 0;
  #last = -1;
  #frame = 1000 / 60;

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

const screen = new ScreenPace();
export const screenFrameMs = (): number => screen.frameMs;

const AHEAD_SHARE = 0.5;
const AHEAD_MOST = 8;

export const aheadUntil = (began: number, frame = screen.frameMs): number =>
  began + Math.min(AHEAD_MOST, AHEAD_SHARE * frame);

export interface Attention {
  readonly touched: number;
  readonly focused: boolean;
  readonly watching?: boolean;
}

export const isAt = (now: number, a: Attention): boolean =>
  (a.focused && a.watching === true) || now - a.touched < (a.focused ? IDLE_MS : HOVER_MS);

export interface Watched {
  readonly target: EventTarget;
  readonly focused: () => boolean;
  readonly now: () => number;
}

const page = (): Watched => ({ target: window, focused: () => document.hasFocus(), now: () => performance.now() });

const unwatched = (): boolean => false;

const TOUCHES = ["pointerdown", "pointermove", "keydown", "wheel"] as const;

export interface Loop {
  wake(): void;
  stop(): void;
  watch(watching: () => boolean): void;
}

export function paced(
  sc: Scope,
  frame: (now: number, dt: number, resting: boolean, entered: number) => void,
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
    next = sc.frame(run, true);
  }
  function ask(t: number): void {
    resting = !isAt(t, { touched, focused: at.focused(), watching: watching() });
    if (!resting) next = sc.frame(run, true);
    else
      next = sc.after(
        Math.max(0, 1000 / REST_FPS - (t - last) - EARLY_MS),
        () => (next = sc.frame(run, true)),
        "pace timer",
      );
  }
  function run(t: number): void {
    // The animation timestamp can be much older than the callback that delivers it.
    const entered = at.now();
    const fullRate = !resting;
    const dt = Math.min(resting ? 1.5 / REST_FPS : STEP_MOST, Math.max(0, (t - last) / 1000));
    last = t;
    ask(entered);
    screen.frame(t, fullRate);
    watchFrame(t, fullRate && !resting);
    frame(t, dt, resting, entered);
  }
  const touch = (): void => {
    touched = at.now();
    if (on && resting) drawNext();
  };
  for (const kind of TOUCHES) sc.on(at.target, kind, touch, { capture: true, passive: true });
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

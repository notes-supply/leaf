/** A page's own frame gaps measure the stalls, with the browser's entries to help explain them. */
import {
  FRAME_CHAR_LIMIT,
  FRAME_DPR_LIMIT,
  FRAME_ENTRY_LIMIT,
  FRAME_GAP_LIMIT_MS,
  FRAME_HARDWARE_LIMIT,
  FRAME_INVOKERS,
  FRAME_OBSERVERS,
  FRAME_REFRESH_LIMIT,
  FRAME_SCRIPT_NAME,
  FRAME_VIEWPORT_LIMIT,
  type FrameObserver,
  type FrameReport,
  type LongFrame,
} from "@sequoia-leaf/core/page-errors.ts";

import { type Scope, scope } from "./scope.ts";

const MINUTE = 60_000;
const QUIET = 10 * MINUTE;
/** A tenth of a millisecond per bin, with the last bin holding gaps of 250 ms or longer. */
const BINS_PER_MS = 10;
const LAST_BIN = 250 * BINS_PER_MS;

type Tally = Pick<
  FrameReport,
  "watchedSeconds" | "frames" | "slow" | "worstGapMs" | "longEntries" | "refreshHz" | "focused"
>;
const emptySlow = () => ({ 50: 0, 100: 0, 250: 0, 500: 0, 1000: 0 });
/** A window of frames judged for the card, in milliseconds. */
const WINDOW_MS = 2000;
/** The share of a window's frames the card's state must be told for (`GlPainter.behind`) for the window to be judged by it. */
const TOLD_SHARE = 0.25;
/** The share of those the card must have been behind as they began, for the card to be what they waited on. */
const BEHIND_SHARE = 0.5;

/** All timestamps are on the same clock as requestAnimationFrame. Only a flush builds a report. */
export class FrameTally {
  #shown = false;
  #last = -1;
  #since = -1;
  #sentAt = -1;
  #frames = 0;
  #watchedMs = 0;
  #worst = 0;
  #slow = emptySlow();
  #bins = new Uint32Array(LAST_BIN + 1);
  #long: LongFrame[] = [];
  #focused = false;
  #focusSince = 0;
  #focusSpent = 0;
  #focusedMs = 0;
  #rateAt = -1;
  #rateFrames = 0;
  #short = false;
  /** Whether the window going is a stretch's first: the page opening, or back from hidden, resting or another window. */
  #opening = true;
  /** In the window going: the frames the card's state was told for, and those it was behind as they began. */
  #told = 0;
  #behind = 0;

  show(shown: boolean): void {
    this.#shown = shown;
    if (!shown) this.pause();
  }

  pause(): void {
    this.#rateAt = -1;
    this.#short = false;
    this.#opening = true;
    this.#last = -1;
    this.#since = -1;
    this.#focusSpent = 0;
  }

  focus(at: number, focused: boolean): void {
    if (this.#last >= 0 && this.#focused) this.#focusSpent += Math.max(0, at - this.#focusSince);
    this.#focusSince = at;
    this.#focused = focused;
    if (!focused) {
      this.#rateAt = -1;
      this.#short = false;
      this.#opening = true;
    }
  }

  /**
   * Returns whether a regular report is due. The first frame of any active stretch seeds the clock.
   * `behind`: whether the card was behind as the frame began (`GlPainter.behind`), null where it cannot be told.
   */
  frame(at: number, fullRate: boolean, behind: boolean | null = null): boolean {
    if (!this.#shown) return false;
    if (!fullRate) {
      this.pause();
      return false;
    }
    const gap = at - this.#last;
    // A stretch starts at its first frame, and again after a gap too long to be a stall.
    if (this.#last < 0 || gap > FRAME_GAP_LIMIT_MS) {
      this.#rateAt = -1;
      this.#short = false;
      this.#opening = true;
      this.#since = at;
      this.#last = at;
      this.#focusSince = at;
      this.#focusSpent = 0;
      if (this.#sentAt < 0) this.#sentAt = at;
      return false;
    }
    if (gap <= 0) return false;
    this.#last = at;
    this.#count(gap, at);
    if (behind !== null) {
      this.#told++;
      if (behind) this.#behind++;
    }
    return at - this.#sentAt >= (this.#slow[100] > 0 ? MINUTE : QUIET);
  }

  #count(ms: number, at: number): void {
    this.#frames++;
    this.#watchedMs += ms;
    this.#focusedMs += Math.min(ms, this.#focusSpent + (this.#focused ? Math.max(0, at - this.#focusSince) : 0));
    this.#focusSpent = 0;
    this.#focusSince = Math.max(at, this.#focusSince);
    this.#worst = Math.max(this.#worst, ms);
    const bin = Math.min(LAST_BIN, Math.round(ms * BINS_PER_MS));
    this.#bins[bin] = (this.#bins[bin] ?? 0) + 1;
    if (ms > 50) this.#slow[50]++;
    if (ms > 100) this.#slow[100]++;
    if (ms > 250) this.#slow[250]++;
    if (ms > 500) this.#slow[500]++;
    if (ms > 1000) this.#slow[1000]++;
  }

  #refresh(share = 0.5): number | null {
    if (!this.#frames) return null;
    let remaining = Math.ceil(this.#frames * share);
    for (let bin = 0; bin < LAST_BIN; bin++) {
      remaining -= this.#bins[bin] ?? 0;
      if (remaining <= 0) return Math.min(FRAME_REFRESH_LIMIT, Math.round((1000 * BINS_PER_MS) / Math.max(1, bin)));
    }
    return null;
  }

  /**
   * Whether to lower the picture's resolution: only when the card is what frames waited on. Frames are
   * judged two seconds at a time, focused and at full rate (a resting frame is never counted). A
   * window is short when it had fewer frames than nine tenths of the screen's (the fast tenth of this
   * tally's frame gaps), the card's state was told for a quarter of them or more, and the card was
   * behind as at least half of those began: it had not drawn the frame before last (`GlPainter.behind`,
   * told only after frames that copied nothing up to it, as the floor painted ahead does). A frame long
   * for the page's own work, a collection, or the browser's leaves the card done, so those never count,
   * however many; nor a window where the card's state is seldom or never told (painting ahead, the 2D
   * painter). A stretch's first window (the page opening, or back from hidden, resting or another
   * window: loading, and painting ahead) is never short. Two short windows running lower it once.
   */
  shortfall(at: number): boolean {
    if (!this.#focused || this.#last < 0) return false;
    if (this.#rateAt < 0) {
      this.#window(at);
      return false;
    }
    const ms = at - this.#rateAt;
    if (ms < WINDOW_MS) return false;
    const refreshHz = this.#refresh(0.1) ?? 0;
    const frames = this.#frames - this.#rateFrames;
    const slow = frames * 1000 < 0.9 * refreshHz * ms;
    const card = this.#told > 0 && this.#told >= TOLD_SHARE * frames && this.#behind >= BEHIND_SHARE * this.#told;
    const short = slow && card && !this.#opening;
    const lower = this.#short && short;
    this.#short = short && !lower;
    this.#opening = false;
    this.#window(at);
    return lower;
  }

  /** A window begins: its frames and the card's state as they began counted from here. */
  #window(at: number): void {
    this.#rateAt = at;
    this.#rateFrames = this.#frames;
    this.#told = 0;
    this.#behind = 0;
  }

  /**
   * Diagnostics are only for work that began after the first frame of this full-rate stretch. Work
   * that ended before the last report was taken went with that report; work still running then
   * belongs to this one.
   */
  observe(entry: PerformanceEntry, endingAt: number): void {
    const ended = entry.startTime + entry.duration;
    if (this.#since < 0 || entry.startTime <= this.#since || ended <= this.#sentAt) return;
    if (entry.duration <= 50 || ended > endingAt) return;
    const durationMs = Math.min(FRAME_GAP_LIMIT_MS, entry.duration);
    const last = this.#long.at(-1);
    if (this.#long.length === FRAME_ENTRY_LIMIT && last && durationMs <= last.durationMs) return;
    this.#long.push({ durationMs, script: topScript(entry, durationMs) });
    this.#long.sort((a, b) => b.durationMs - a.durationMs);
    if (this.#long.length > FRAME_ENTRY_LIMIT) this.#long.pop();
  }

  /** Takes the tally once, including quiet stretches when hiding or closing. */
  take(at: number): Tally | null {
    if (this.#frames === 0) return null;
    const tally = {
      watchedSeconds: this.#watchedMs / 1000,
      frames: this.#frames,
      slow: this.#slow,
      worstGapMs: this.#worst,
      longEntries: this.#long,
      refreshHz: this.#refresh(),
      focused: this.#focusedMs > this.#watchedMs / 2,
    };
    this.#sentAt = at;
    this.#rateAt = -1;
    this.#frames = 0;
    this.#watchedMs = 0;
    this.#focusedMs = 0;
    this.#worst = 0;
    this.#slow = emptySlow();
    this.#long = [];
    this.#bins.fill(0);
    return tally;
  }
}

interface ScriptTiming {
  readonly sourceURL: string;
  readonly sourceFunctionName: string;
  readonly sourceCharPosition?: number;
  readonly invokerType?: string;
  readonly duration: number;
  readonly forcedStyleAndLayoutDuration: number;
}

function hasScripts(
  entry: PerformanceEntry,
): entry is PerformanceEntry & { readonly scripts: readonly ScriptTiming[] } {
  return entry.entryType === "long-animation-frame" && "scripts" in entry && Array.isArray(entry.scripts);
}

/**
 * The script a long frame is blamed on, as its page's folder and its file: `works/index-abc.js`.
 * Town, the Works and the Raid each build to `index-<hash>.js`, and a page's long frames can blame
 * the game in its door, so the file alone does not say whose script it was.
 */
function scriptFile(source: string): string {
  // Inline or opaque sources can contain page text. Only the end of a web URL's path is useful here.
  if (!/^https?:\/\//.test(source)) return "";
  try {
    const parts = new URL(source).pathname.split("/").filter((part) => part !== "");
    const named = parts.slice(-2).map((part) => part.replace(/[^\w.-]/g, "_"));
    return named.join("/").slice(-FRAME_SCRIPT_NAME);
  } catch {
    return "";
  }
}

function charPosition(at: number | undefined): number {
  return at !== undefined && Number.isInteger(at) && at >= 0 ? Math.min(FRAME_CHAR_LIMIT, at) : -1;
}

function topScript(entry: PerformanceEntry, durationMs: number): LongFrame["script"] {
  if (!hasScripts(entry)) return null;
  let top: ScriptTiming | undefined;
  for (const script of entry.scripts) if (top === undefined || script.duration > top.duration) top = script;
  if (top === undefined) return null;
  const scriptMs = Math.min(durationMs, top.duration);
  return {
    file: scriptFile(top.sourceURL),
    functionName: top.sourceFunctionName.slice(0, FRAME_SCRIPT_NAME),
    charPosition: charPosition(top.sourceCharPosition),
    invokerType: FRAME_INVOKERS.find((invoker) => invoker === top.invokerType) ?? "other",
    durationMs: scriptMs,
    forcedLayoutMs: Math.min(scriptMs, top.forcedStyleAndLayoutDuration),
  };
}

/** The observer is detached while idle or hidden. The frame loop supplies the only clock for sending. */
function observeFrames(tally: FrameTally, type: FrameObserver | null) {
  if (type === null) return null;
  const read = (entries: readonly PerformanceEntry[], end: number) => {
    for (const entry of entries) tally.observe(entry, end);
  };
  const observer = new PerformanceObserver((list) => read(list.getEntries(), Infinity));
  return {
    start: () => observer.observe({ type }),
    read: (end: number) => read(observer.takeRecords(), end),
    stop: () => observer.disconnect(),
  };
}

function device(): Pick<
  FrameReport,
  "hardwareConcurrency" | "deviceMemory" | "devicePixelRatio" | "viewportWidth" | "viewportHeight" | "embedded"
> {
  const memory = "deviceMemory" in navigator ? navigator.deviceMemory : null;
  return {
    hardwareConcurrency: Math.min(FRAME_HARDWARE_LIMIT, navigator.hardwareConcurrency || 1),
    deviceMemory: typeof memory === "number" ? Math.min(FRAME_HARDWARE_LIMIT, memory) : null,
    devicePixelRatio: Math.min(FRAME_DPR_LIMIT, window.devicePixelRatio || 1),
    viewportWidth: Math.min(FRAME_VIEWPORT_LIMIT, window.innerWidth),
    viewportHeight: Math.min(FRAME_VIEWPORT_LIMIT, window.innerHeight),
    embedded: window.top !== window,
  };
}

type FrameSample = Omit<FrameReport, "page" | "version" | "browser" | "kind">;

type FrameWatch = { readonly frame: (at: number, fullRate: boolean) => void; readonly pause: () => void };
const watched: { current: FrameWatch | null; shortfall?: () => void; behind?: () => boolean | null } = {
  current: null,
};

/**
 * The game may trade resolution for frames while its full-rate loop is focused, only when its card is
 * what they waited on: `behind` says whether the card was behind as the last frame began (its
 * painter's, `Painter.behind`), and `fn` is called when two windows running were short for it
 * (`FrameTally.shortfall`).
 */
export function onFrameShortfall(sc: Scope, fn: () => void, behind: () => boolean | null): void {
  watched.shortfall = fn;
  watched.behind = behind;
  sc.hold(() => {
    if (watched.shortfall !== fn) return;
    delete watched.shortfall;
    delete watched.behind;
  });
}

export function watchFrames(
  send: (sample: FrameSample) => void,
  onLeaving: (leave: () => void) => () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const sc = scope();
  const tally = new FrameTally();
  const observer =
    FRAME_OBSERVERS.find((type) => globalThis.PerformanceObserver?.supportedEntryTypes?.includes(type)) ?? null;
  const entries = observeFrames(tally, observer);
  let shown = false;
  let observing = false;
  let due = false;

  const flush = (at: number) => {
    due = false;
    if (observing) entries?.read(at);
    const report = tally.take(at);
    if (report) send({ ...report, ...device(), observer });
  };
  const pause = (at: number) => {
    if (observing) {
      entries?.read(at);
      entries?.stop();
      observing = false;
    }
    tally.pause();
  };
  const visibility = (show: boolean) => {
    shown = show;
    const at = performance.now();
    if (show) tally.focus(at, document.hasFocus());
    else {
      flush(at);
      pause(at);
    }
    tally.show(show);
  };
  const mine: FrameWatch = {
    frame(at, fullRate) {
      if (!shown) return;
      // Give Chromium a turn to deliver the LoAF entry for the gap that made this report due.
      if (due) flush(performance.now());
      if (!fullRate) {
        pause(at);
        return;
      }
      due = tally.frame(at, true, watched.behind?.() ?? null);
      if (watched.shortfall && tally.shortfall(at)) watched.shortfall();
      if (!observing && entries) {
        entries.start();
        observing = true;
      }
    },
    pause: () => {
      if (shown) pause(observing ? performance.now() : 0);
    },
  };

  watched.current = mine;
  sc.hold(onLeaving(() => visibility(false)));
  sc.on(document, "visibilitychange", () => {
    if (!document.hidden) visibility(true);
  });
  sc.on(window, "pageshow", () => visibility(!document.hidden));
  sc.on(window, "focus", () => {
    if (shown) tally.focus(performance.now(), true);
  });
  sc.on(window, "blur", () => {
    if (shown) tally.focus(performance.now(), false);
  });
  sc.hold(() => {
    entries?.stop();
    if (watched.current === mine) watched.current = null;
  });
  visibility(!document.hidden);
  return () => sc.close();
}

/** Called only by the game's existing frame loop. */
export const watchFrame = (at: number, fullRate: boolean): void => watched.current?.frame(at, fullRate);
export const pauseFrameWatch = (): void => watched.current?.pause();

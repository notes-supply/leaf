import {
  type DrawingPaths,
  FRAME_GAP_LIMIT_MS,
  WORKS_PARTS,
  type WorksFrames,
  type WorksGap,
  type WorksPart,
  type WorksTimes,
} from "@sequoia-leaf/core/page-errors.ts";

const activity = () => ({ frames: 0, slow: 0 });
const empty = () => ({
  px: 0,
  zoom: activity(),
  pan: activity(),
  still: activity(),
  wide: 0, // Retired worker. Older servers require this count.
  kept: 0,
  parts: {} as Partial<Record<WorksPart, number>>,
  fenceSamples: 0,
  behind: 0,
  afterBehindMs: 0,
});

export const TIMER_MS = 50;

/** Reuse one draw's timings. The next animation callback tells us whether its gap counted. */
export class WorksWindow {
  #totals = empty();
  readonly #ms: WorksTimes = {};
  #opened = -1;
  #longest = 0;
  #worst: WorksGap | undefined;
  #overrun: { next: number; ms: WorksTimes } | undefined;
  // A timer can run after the browser stamped a frame but before it called us.
  // Keep the timestamps for one maximum gap and read them only for a new worst.
  readonly #ticks = new Float64Array(Math.ceil(FRAME_GAP_LIMIT_MS / TIMER_MS) + 1);
  #next = 0;
  #elapsed = 0;
  // An input, a read or a map upload can run before the next animation
  // callback but after its timestamp. Split such work at the timestamp.
  readonly #jobs: { part: WorksPart; from: number; to: number }[] = [];
  #px = 0;
  #x = 0;
  #y = 0;
  #activity: WorksGap["activity"] = "still";
  start = 0;
  kept = false;

  #paths: DrawingPaths;
  constructor(paths: DrawingPaths) {
    this.#paths = paths;
  }

  useCanvas(): void {
    this.#paths = { renderer: "2d", sprites: false, sheets: false };
    this.take();
    this.#overrun = undefined;
    this.#px = 0;
  }

  begin(at: number, entered = at): void {
    if (this.#opened < 0) this.#opened = at;
    this.start = at;
    this.kept = false;
    this.#elapsed = 0;
    for (const part of WORKS_PARTS) this.#ms[part] = 0;
    for (const { part, from, to } of this.#jobs) {
      const ms = Math.min(to, entered) - Math.max(from, at);
      if (ms > 0) this.add(part, ms);
    }
    this.#jobs.length = 0;
    this.reached("callback", entered);
  }

  view(px: number, x: number, y: number, easing: boolean): void {
    const hadView = this.#px > 0;
    this.#activity =
      easing || (hadView && this.#px !== px) ? "zoom" : hadView && (this.#x !== x || this.#y !== y) ? "pan" : "still";
    this.#px = px;
    this.#x = x;
    this.#y = y;
  }

  add(part: WorksPart, ms: number): void {
    this.#ms[part] = (this.#ms[part] ?? 0) + ms;
    this.#elapsed += ms;
  }

  /** Up to the first drawing lap, charge just what the earlier parts left. */
  reached(part: WorksPart, at: number): void {
    this.add(part, Math.max(0, at - this.start - this.#elapsed));
  }

  /** Work outside the draw. Keep only substantial jobs until the next timestamp,
   * bounded even if frames stop while the page is in the background. */
  between(part: WorksPart, from: number, to: number): void {
    if (to <= from) return;
    this.add(part, to - from);
    if (to - from >= 1 && this.#jobs.length < 32) this.#jobs.push({ part, from, to });
  }

  timer(at: number): void {
    this.#ticks[this.#next] = at;
    this.#next = (this.#next + 1) % this.#ticks.length;
  }

  #timers(gap: number): NonNullable<WorksGap["timers"]> {
    let count = 0;
    let first = gap;
    let last = 0;
    let quiet = 0;
    for (let i = 1; i <= this.#ticks.length; i++) {
      const at = this.#ticks[(this.#next - i + this.#ticks.length) % this.#ticks.length] ?? 0;
      const ms = at - this.start;
      if (ms <= 0) break;
      if (ms >= gap) continue;
      if (count === 0) last = ms;
      count++;
      quiet = Math.max(quiet, first - ms);
      first = ms;
    }
    return {
      count,
      quietMs: Math.round(Math.max(first, quiet)),
      ...(count > 0 && { firstMs: Math.round(first), lastMs: Math.round(last) }),
    };
  }

  #times(): WorksTimes {
    const times: WorksTimes = {};
    for (const part of WORKS_PARTS) {
      const ms = Math.round(this.#ms[part] ?? 0);
      if (ms > 0) times[part] = Math.min(ms, FRAME_GAP_LIMIT_MS);
    }
    return times;
  }

  count(gap: number, slow: boolean, behind: boolean | null): void {
    // The rest belongs to the callback about to begin, even on a short frame.
    const end = this.start + gap;
    for (const { part, from, to } of this.#jobs) {
      if (to > end) this.add(part, Math.max(from, end) - to);
    }
    const t = this.#totals;
    const mode = t[this.#activity];
    t.px = this.#px;
    mode.frames++;
    if (this.kept) t.kept++;
    // Firefox can stamp the next frame before this callback finished. The expensive
    // draw then has a short gap and the next frame starts hundreds of ms "late".
    const previous = this.#overrun;
    this.#overrun = this.#elapsed > gap + 50 ? { next: this.start + gap, ms: this.#times() } : undefined;
    if (!slow) return;
    mode.slow++;
    const after = Math.max(0, gap - Math.max(0, this.#elapsed));
    this.#ms.after = after;
    let largest: WorksPart = "after";
    for (const part of WORKS_PARTS) {
      if ((this.#ms[part] ?? 0) > (this.#ms[largest] ?? 0)) largest = part;
    }
    t.parts[largest] = (t.parts[largest] ?? 0) + 1;
    if (gap > this.#longest) {
      this.#longest = gap;
      this.#worst = {
        ageMs: Math.round(this.start - this.#opened),
        activity: this.#activity,
        px: this.#px,
        kept: this.kept,
        behind,
        part: largest,
        ms: this.#times(),
        timers: this.#timers(gap),
        ...(previous && Math.abs(previous.next - this.start) < 0.01 && { previous: previous.ms }),
      };
    }
    // The painter's fence can show outstanding work. The rest of the gap also includes
    // scheduling, compositing and other callbacks, so this is not a GPU timer.
    if (behind !== null) t.fenceSamples++;
    if (behind) {
      t.behind++;
      t.afterBehindMs += after;
    }
  }

  take(): WorksFrames {
    const t = this.#totals;
    const worst = this.#worst;
    this.#totals = empty();
    this.#longest = 0;
    this.#worst = undefined;
    return { ...this.#paths, ...t, ...(worst && { worst }), afterBehindMs: Math.round(t.afterBehindMs) };
  }
}

/** The page keeps one frame. Only the meter and review tools keep running sums or rows. */
export const spent: {
  window: WorksWindow | null;
  on: boolean;
  at: number;
  ms: Record<string, number>;
  /** With a list here (a review page's recording), each frame of the page's own: when it began, and its work by part. */
  frames: { at: number; parts: Record<string, number> }[] | null;
} = { window: null, on: false, at: 0, ms: {}, frames: null };
/** The time since the last call belongs to `part`; with no part, a frame's work begins here. */
export function lap(part?: WorksPart | "until free" | "flush"): void {
  if (!spent.on && !spent.window) return;
  const now = performance.now();
  if (spent.window && part !== "until free" && part !== "flush") {
    if (part) spent.window.add(part, now - spent.at);
    else spent.window.reached("before", now);
  }
  if (spent.on && part) {
    spent.ms[part] = (spent.ms[part] ?? 0) + now - spent.at;
    const frame = spent.frames?.at(-1);
    if (frame) frame.parts[part] = (frame.parts[part] ?? 0) + now - spent.at;
  } else if (spent.on) spent.frames?.push({ at: now, parts: {} });
  spent.at = now;
}

/** Keep the scheduling evidence for the longest opening gap only. A 50 ms timer that
 * keeps firing between draws shows that the page could run other tasks during the gap. */
export class OpeningGap {
  at = -1;
  longest = 0;
  parts = "";
  hidden = false;
  blurred = false;
  timers = 0;
  #last = -1;
  #resting = false;

  frame(
    now: number,
    row: NonNullable<typeof spent.frames>[number] | undefined,
    resting: boolean,
    hidden: boolean,
    focused: boolean,
  ): void {
    if (this.at < 0) this.at = now;
    const gap = now - this.#last;
    if (this.#last >= 0 && gap > this.longest) {
      this.longest = gap;
      this.parts = row ? gapParts(gap, row.at - this.#last, row.parts) : "";
      if (gap >= 250) {
        const visibility = this.hidden || hidden ? "hidden" : this.blurred || !focused ? "blur" : "focused";
        const wait = `${this.#resting ? "rest" : "full"} ${visibility}, timers ${this.timers}`;
        this.parts = this.parts ? `${this.parts}, ${wait}` : wait;
      }
    }
    // paced() chooses how to request the NEXT draw before calling us. A late
    // callback may itself cross the idle threshold even if no rest was scheduled.
    this.#last = now;
    this.#resting = resting;
    this.hidden = hidden;
    this.blurred = !focused;
    this.timers = 0;
  }
}

/**
 * What a gap of `gap` ms between two frames' beginnings went on, for a page report: the first frame's
 * parts, its work begun `before` ms into the gap, and what came after its work. The four largest of
 * 20 ms or more, as "floor 412, after 80".
 */
export function gapParts(gap: number, before: number, parts: Record<string, number>): string {
  const all: [string, number][] = [["before", before], ...Object.entries(parts)];
  all.push(["after", all.reduce((rest, [, ms]) => rest - ms, gap)]);
  return all
    .filter(([, ms]) => ms >= 20)
    .toSorted((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([part, ms]) => `${part} ${Math.round(ms)}`)
    .join(", ");
}

import {
  type DrawingPaths,
  FRAME_GAP_LIMIT_MS,
  WORKS_PARTS,
  WORKS_TIMERS,
  type WorksFrames,
  type WorksGap,
  type WorksPart,
  type WorksTimer,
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

const HISTORY = 1024;
type Span = { part: WorksPart; from: number; to: number };
const timers = new Set<WorksPart>(WORKS_TIMERS);
const isTimer = (part: WorksPart): part is WorksTimer => timers.has(part);

/** Store spans in a bounded ring. Only a slow frame has to total them. */
export class WorksWindow {
  #totals = empty();
  #opened = -1;
  #longest = 0;
  #worst: WorksGap | undefined;
  #overrun: { next: number; ms: WorksTimes } | undefined;
  // A timer can run after the browser stamped a frame but before it called us.
  // Keep the timestamps for one maximum gap and read them only for a new worst.
  readonly #ticks = new Float64Array(Math.ceil(FRAME_GAP_LIMIT_MS / TIMER_MS) + 1);
  #next = 0;
  #entered = 0;
  #cursor = 0;
  readonly #jobs: Span[] = [];
  #write = 0;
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
    this.#entered = this.#cursor = entered;
  }

  view(px: number, x: number, y: number, easing: boolean): void {
    const hadView = this.#px > 0;
    this.#activity =
      easing || (hadView && this.#px !== px) ? "zoom" : hadView && (this.#x !== x || this.#y !== y) ? "pan" : "still";
    this.#px = px;
    this.#x = x;
    this.#y = y;
  }

  reached(part: WorksPart, at: number): void {
    if (at > this.#cursor) this.between(part, this.#cursor, at);
    this.#cursor = at;
  }

  /** Keep even a timer shorter than the clock resolution. Reuse its slot after a full turn. */
  between(part: WorksPart, from: number, to: number): void {
    const job = (this.#jobs[this.#write] ??= { part, from, to });
    job.part = part;
    job.from = from;
    job.to = to;
    this.#write = (this.#write + 1) % HISTORY;
  }

  timer(at: number): void {
    this.#ticks[this.#next] = at;
    this.#next = (this.#next + 1) % this.#ticks.length;
  }

  #timers(gap: number, ran: Partial<Record<WorksTimer, number>>): NonNullable<WorksGap["timers"]> {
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
      ...(Object.keys(ran).length > 0 && { ran }),
      ...(count > 0 && { firstMs: Math.round(first), lastMs: Math.round(last) }),
    };
  }

  // A browser can stamp a frame part way through the previous draw, an input, or a timer.
  // Intersect each span with the gap exactly once. Keep the two unobserved waits separate.
  #times(start: number, end: number, ran?: Partial<Record<WorksTimer, number>>): WorksTimes {
    const times: WorksTimes = {};
    let before = Math.max(0, Math.min(end, this.#entered) - start);
    let after = end - start - before;
    let until = end;
    for (let i = 1; i <= HISTORY; i++) {
      const job = this.#jobs[(this.#write - i + HISTORY) % HISTORY];
      if (!job || job.to < start) break;
      const { part, from, to } = job;
      if (from >= end) continue;
      if (ran && from >= start && isTimer(part)) ran[part] = (ran[part] ?? 0) + 1;
      const a = Math.max(start, from);
      const b = Math.min(until, to);
      if (b <= a) continue;
      times[part] = (times[part] ?? 0) + (b - a);
      const early = Math.max(0, Math.min(this.#entered, b) - a);
      before -= early;
      after -= b - a - early;
      until = a;
    }
    if (before > 0) times.delivery = before;
    if (after > 0) times.after = after;
    return times;
  }

  /** A journey can sample a fast frame too. The page itself only totals slow frames. */
  sample() {
    return { at: this.start, px: this.#px, ms: this.#times(this.start, performance.now()) };
  }

  count(gap: number, slow: boolean, behind: boolean | null): void {
    const end = this.start + gap;
    const t = this.#totals;
    const mode = t[this.#activity];
    t.px = this.#px;
    mode.frames++;
    if (this.kept) t.kept++;
    const previous = this.#overrun;
    this.#overrun =
      this.#cursor > end + 50 ? { next: end, ms: rounded(this.#times(this.#entered, this.#cursor)) } : undefined;
    if (!slow) return;
    mode.slow++;
    const ran = gap > this.#longest ? {} : undefined;
    const ms = this.#times(this.start, end, ran);
    const after = ms.after ?? 0;
    let largest: WorksPart = "after";
    for (const part of WORKS_PARTS) {
      if ((ms[part] ?? 0) > (ms[largest] ?? 0)) largest = part;
    }
    t.parts[largest] = (t.parts[largest] ?? 0) + 1;
    if (ran) {
      this.#longest = gap;
      this.#worst = {
        ageMs: Math.round(this.start - this.#opened),
        activity: this.#activity,
        px: this.#px,
        kept: this.kept,
        behind,
        part: largest,
        ms: rounded(ms),
        timers: this.#timers(gap, ran),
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

function rounded(ms: WorksTimes): WorksTimes {
  const times: WorksTimes = {};
  for (const part of WORKS_PARTS) {
    const value = Math.round(ms[part] ?? 0);
    if (value > 0) times[part] = Math.min(value, FRAME_GAP_LIMIT_MS);
  }
  return times;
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
    spent.window.reached(part ?? "opening", now);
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

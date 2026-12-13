import { type DrawingPaths, WORKS_PARTS, type WorksFrames, type WorksPart } from "@sequoia-leaf/core/page-errors.ts";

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

/** Reuse one draw's timings. The next animation callback tells us whether its gap counted. */
export class WorksWindow {
  #totals = empty();
  readonly #ms: Partial<Record<WorksPart, number>> = {};
  #elapsed = 0;
  #px = 0;
  #x = 0;
  #y = 0;
  #activity: "zoom" | "pan" | "still" = "still";
  start = 0;
  kept = false;

  #paths: DrawingPaths;
  constructor(paths: DrawingPaths) {
    this.#paths = paths;
  }

  useCanvas(): void {
    this.#paths = { renderer: "2d", sprites: false, sheets: false };
    this.#totals = empty();
    this.#px = 0;
  }

  begin(at: number): void {
    this.start = at;
    this.kept = false;
    this.#elapsed = 0;
    for (const part of WORKS_PARTS) this.#ms[part] = 0;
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

  count(gap: number, slow: boolean, behind: boolean | null): void {
    const t = this.#totals;
    const mode = t[this.#activity];
    t.px = this.#px;
    mode.frames++;
    if (this.kept) t.kept++;
    if (!slow) return;
    mode.slow++;
    const after = Math.max(0, gap - Math.max(0, this.#elapsed));
    this.#ms.after = after;
    let largest: WorksPart = "after";
    for (const part of WORKS_PARTS) {
      if ((this.#ms[part] ?? 0) > (this.#ms[largest] ?? 0)) largest = part;
    }
    t.parts[largest] = (t.parts[largest] ?? 0) + 1;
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
    this.#totals = empty();
    return { ...this.#paths, ...t, afterBehindMs: Math.round(t.afterBehindMs) };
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
  if (spent.window && part !== "until free" && part !== "flush")
    spent.window.add(part ?? "before", now - (part ? spent.at : spent.window.start));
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

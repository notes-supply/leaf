/**
 * What a page allocates and how often its heap is collected, from the browser's own record of it: never
 * from a heap's size read by the page, which swings with every collection.
 *
 * A view is what the page did between two marks, `performance.mark("<view>:start")` and
 * `performance.mark("<view>:end")`, made on the thread measured. Both browsers stamp a mark on the same
 * clock as their collections. The thread the marks are on is the one measured; the page's other threads
 * (its workers) are summed beside it.
 *
 * - **Chromium**, over the driver's own port (`drive.ts`): `gcStart(port)` once the page has been
 *   navigated to, and what it gives back once the steps are done. It records three kinds of trace event:
 *   V8's `MinorGC` and `MajorGC` (each with the heap's size before and after), its incremental marking
 *   steps, and `UpdateCounters`, the heap's size as each of the page's callbacks returns. Bytes allocated
 *   are the heap's growth between those readings, a collection's own drop left out.
 * - **Firefox**, from a profile written by its profiler (`MOZ_PROFILER_SHUTDOWN`):
 *   `firefoxViews(profile)` reads the same views as JSON. Bytes allocated are what
 *   each nursery collection found in the nursery (`GCMinor`'s `bytes_used`), spread over the time since
 *   the collection before it.
 *
 * A run with this on is not a run to time frames in.
 */

/** One collection: when it began and how long it held its thread (ms), and what it freed (bytes). */
interface Gc {
  readonly at: number;
  readonly ms: number;
  readonly major: boolean;
  readonly freed: number;
  /** What the browser says filled before it and was left after it, where that is one number to follow. */
  readonly fill: readonly [number, number] | null;
}

/** A thread's collections, the collector's other work on it, and readings of what has filled. */
interface Thread {
  readonly gcs: Gc[];
  readonly work: { readonly at: number; readonly ms: number }[];
  readonly reads: { readonly at: number; readonly bytes: number }[];
}

export interface GcTally {
  /** Collections begun in the view. */
  readonly minor: number;
  readonly major: number;
  /** How long the collector held the thread, in ms: its collections, and its marking and slices between them. */
  readonly pauseMs: number;
  /** Bytes the view's collections freed. */
  readonly freed: number;
  /** Bytes allocated in the view. */
  readonly allocated: number;
  /** Readings the allocated bytes rest on: none, and they are spread from outside the view. */
  readonly reads: number;
}

export interface GcView extends GcTally {
  readonly view: string;
  readonly ms: number;
  /** The measured process's other threads, together. */
  readonly workers: GcTally;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const round = (v: number): number => Math.round(v * 100) / 100;
const thread = (): Thread => ({ gcs: [], work: [], reads: [] });
const EDGE = /^(.+):(start|end)$/;

/** What a thread's collector did from `from` to `to`. */
function tally(t: Thread, from: number, to: number): GcTally {
  const inside = (at: number): boolean => at >= from && at < to;
  const gcs = t.gcs.filter((g) => inside(g.at));
  // What has filled, in order: each reading, and each collection's fill before it and after it. The step
  // into a collection's end is the collection, not the page.
  const points = [
    ...t.reads.map((r) => ({ at: r.at, bytes: r.bytes, swept: false })),
    ...t.gcs.flatMap((g) =>
      g.fill
        ? [
            { at: g.at, bytes: g.fill[0], swept: false },
            { at: g.at + g.ms, bytes: g.fill[1], swept: true },
          ]
        : [],
    ),
  ].toSorted((a, b) => a.at - b.at);
  let allocated = 0;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    if (!a || !b || b.swept || b.bytes <= a.bytes) continue;
    // A step that crosses the view's edge gives the view its share by time.
    const share = b.at > a.at ? (Math.min(b.at, to) - Math.max(a.at, from)) / (b.at - a.at) : Number(inside(b.at));
    if (share > 0) allocated += (b.bytes - a.bytes) * share;
  }
  // A collection inside a slice of another holds the thread once.
  let [pause, until] = [0, from];
  for (const h of [...gcs, ...t.work.filter((w) => inside(w.at))].toSorted((a, b) => a.at - b.at)) {
    pause += Math.max(0, h.at + h.ms - Math.max(h.at, until));
    until = Math.max(until, h.at + h.ms);
  }
  return {
    minor: gcs.filter((g) => !g.major).length,
    major: gcs.filter((g) => g.major).length,
    pauseMs: round(pause),
    freed: Math.round(gcs.reduce((n, g) => n + g.freed, 0)),
    allocated: Math.round(allocated),
    reads: points.filter((p) => inside(p.at)).length,
  };
}

const NONE: GcTally = { minor: 0, major: 0, pauseMs: 0, freed: 0, allocated: 0, reads: 0 };
const sum = (a: GcTally, b: GcTally): GcTally => ({
  minor: a.minor + b.minor,
  major: a.major + b.major,
  pauseMs: round(a.pauseMs + b.pauseMs),
  freed: a.freed + b.freed,
  allocated: a.allocated + b.allocated,
  reads: a.reads + b.reads,
});

/** A mark's edge of a view, on the thread it was made on. */
interface Edge {
  readonly thread: string;
  readonly view: string;
  readonly end: boolean;
  readonly at: number;
}

/** A view's span on its thread. */
interface Span {
  readonly thread: string;
  readonly view: string;
  readonly from: number;
  readonly to: number;
}

/** The views marked, in the order they began: each the first `end` after a `start` on the same thread. */
function spans(edges: readonly Edge[]): Span[] {
  return edges
    .filter((s) => !s.end)
    .flatMap((s) => {
      const e = edges.find((x) => x.end && x.view === s.view && x.thread === s.thread && x.at >= s.at);
      return e ? [{ thread: s.thread, view: s.view, from: s.at, to: e.at }] : [];
    })
    .toSorted((a, b) => a.from - b.from);
}

/** A view's tally; `threads` are keyed `<process>:<thread>`. */
function viewOf(threads: ReadonlyMap<string, Thread>, s: Span): GcView {
  const process = s.thread.slice(0, s.thread.indexOf(":") + 1);
  const others = [...threads].filter(([k]) => k !== s.thread && k.startsWith(process));
  return {
    view: s.view,
    ms: round(s.to - s.from),
    ...tally(threads.get(s.thread) ?? thread(), s.from, s.to),
    workers: others.reduce((n, [, t]) => sum(n, tally(t, s.from, s.to)), NONE),
  };
}

/** Whether a trace event is one of the few this reads (the rest are dropped as they arrive). */
const wanted = (e: unknown): boolean =>
  isRecord(e) &&
  typeof e.name === "string" &&
  (e.name === "MinorGC" ||
    e.name === "MajorGC" ||
    e.name === "UpdateCounters" ||
    e.name === "V8.GCIncrementalMarking" ||
    (typeof e.cat === "string" && e.cat.includes("blink.user_timing")));

/** The views in Chromium's trace events (times in microseconds, as it gives them). */
export function chromiumViews(events: readonly unknown[]): GcView[] {
  const threads = new Map<string, Thread>();
  const edges: Edge[] = [];
  const open = new Map<string, { at: number; before: number; major: boolean }>();
  for (const e of events) {
    if (!isRecord(e) || typeof e.name !== "string") continue;
    const key = `${num(e.pid)}:${num(e.tid)}`;
    const at = num(e.ts) / 1000;
    const args = isRecord(e.args) ? e.args : {};
    const t = threads.get(key) ?? thread();
    threads.set(key, t);
    const gc = (began: number, ms: number, before: number, major: boolean): void => {
      const after = num(args.usedHeapSizeAfter);
      t.gcs.push({ at: began, ms, major, freed: before - after, fill: [before, after] });
    };
    if (e.name === "MinorGC" || e.name === "MajorGC") {
      const major = e.name === "MajorGC";
      // One event with its length, as Chromium's JSON has a finished slice; or its begin and end apart.
      if (e.ph === "X") gc(at, num(e.dur) / 1000, num(args.usedHeapSizeBefore), major);
      else if (e.ph === "B") open.set(key, { at, before: num(args.usedHeapSizeBefore), major });
      else if (e.ph === "E") {
        const began = open.get(key);
        open.delete(key);
        if (began) gc(began.at, at - began.at, began.before, began.major);
      }
    } else if (e.name === "V8.GCIncrementalMarking") {
      if (e.ph === "X") t.work.push({ at, ms: num(e.dur) / 1000 });
    } else if (e.name === "UpdateCounters") {
      const data = isRecord(args.data) ? args.data : {};
      if (typeof data.jsHeapSizeUsed === "number") t.reads.push({ at, bytes: data.jsHeapSizeUsed });
    } else {
      const edge = EDGE.exec(e.name);
      if (edge?.[1]) edges.push({ thread: key, view: edge[1], end: edge[2] === "end", at });
    }
  }
  return spans(edges).map((s) => viewOf(threads, s));
}

/** Begin a tracing session on Chromium's browser socket. Only the marked views are returned. */
export async function gcStart(port: number): Promise<() => Promise<GcView[]>> {
  // Tracing is the browser's to start in headless Chromium, not the page's (`apps/town/review/perf-drivers.ts`).
  const version: unknown = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  if (!isRecord(version) || typeof version.webSocketDebuggerUrl !== "string") throw new Error("No browser socket");
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((ok, bad) => {
    ws.addEventListener("open", ok, { once: true });
    ws.addEventListener("error", () => bad(new Error("The browser's socket did not open")), {
      once: true,
    });
  });
  const events: unknown[] = [];
  const done = Promise.withResolvers<void>();
  const answers = new Map<number, (error: unknown) => void>();
  ws.addEventListener("message", (m) => {
    const msg: unknown = JSON.parse(String(m.data));
    if (!isRecord(msg)) return;
    if (typeof msg.id === "number") answers.get(msg.id)?.(msg.error);
    else if (msg.method === "Tracing.tracingComplete") done.resolve();
    else if (msg.method === "Tracing.dataCollected" && isRecord(msg.params) && Array.isArray(msg.params.value))
      for (const e of msg.params.value) if (wanted(e)) events.push(e);
  });
  const browser = async (id: number, method: string, params: Record<string, unknown> = {}): Promise<void> => {
    const error = await new Promise((ok) => {
      answers.set(id, ok);
      ws.send(JSON.stringify({ id, method, params }));
    });
    if (error !== undefined) throw new Error(`${method}: ${JSON.stringify(error)}`);
  };
  await browser(1, "Tracing.start", {
    transferMode: "ReportEvents",
    traceConfig: {
      recordMode: "recordContinuously",
      // `v8` has the collections without the timeline's every task; the counters are the timeline's, off by default.
      includedCategories: ["v8", "blink.user_timing", "disabled-by-default-devtools.timeline"],
    },
  });
  return async () => {
    await browser(2, "Tracing.end");
    const timer = setTimeout(() => done.reject(new Error("The trace never ended")), 30_000);
    try {
      await done.promise;
    } finally {
      clearTimeout(timer);
      ws.close();
    }
    return chromiumViews(events);
  };
}

/** A profile's process and those under it. */
const processes = (p: unknown): unknown[] =>
  isRecord(p) ? [p, ...(Array.isArray(p.processes) ? p.processes.flatMap((c) => processes(c)) : [])] : [];

/** The views in a Firefox profile: every process in it, every thread (times in ms from each process's start). */
export function firefoxViews(profile: unknown): GcView[] {
  return processes(profile).flatMap((p, n) =>
    isRecord(p) && Array.isArray(p.threads) ? firefoxProcess(p.threads, n) : [],
  );
}

function firefoxProcess(list: readonly unknown[], process: number): GcView[] {
  const threads = new Map<string, Thread>();
  const edges: Edge[] = [];
  for (const [i, th] of list.entries()) {
    const markers = isRecord(th) && isRecord(th.markers) ? th.markers : {};
    const schema = isRecord(markers.schema) ? markers.schema : {};
    const key = `${process}:${i}`;
    const t = thread();
    threads.set(key, t);
    for (const row of Array.isArray(markers.data) ? markers.data : []) {
      const data: unknown = Array.isArray(row) ? row[num(schema.data)] : null;
      if (!Array.isArray(row) || !isRecord(data)) continue;
      const at = num(row[num(schema.startTime)]);
      const ms = Math.max(0, num(row[num(schema.endTime)]) - at);
      if (data.type === "UserTiming" && typeof data.name === "string" && data.entryType !== "measure") {
        const edge = EDGE.exec(data.name);
        if (edge?.[1]) edges.push({ thread: key, view: edge[1], end: edge[2] === "end", at });
      } else if (data.type === "GCMinor" && isRecord(data.nursery) && data.nursery.status === "complete") {
        const used = num(data.nursery.bytes_used);
        // The nursery is empty after it: what it held was allocated since the collection before.
        t.gcs.push({
          at,
          ms,
          major: false,
          freed: used - num(data.nursery.bytes_tenured),
          fill: [used, 0],
        });
      } else if (data.type === "GCMajor" && isRecord(data.timings) && data.timings.status === "completed") {
        // Its slices hold the thread, not the whole of it; it is counted where it ends.
        const freed = num(data.timings.allocated_bytes) - num(data.timings.post_heap_size);
        t.gcs.push({ at: at + ms, ms: 0, major: true, freed, fill: null });
      } else if (data.type === "GCSlice") t.work.push({ at, ms });
    }
  }
  return spans(edges).map((s) => viewOf(threads, s));
}

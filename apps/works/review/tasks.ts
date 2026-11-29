/** Read the Works renderer from a Chromium JSON trace or a raw Firefox Profiler JSON capture.
 * Run the signed-in exercise with the profiler already recording so its marks identify the page. */
import { argv } from "bun";

interface Interval {
  name: string;
  at: number;
  ms: number;
}

interface TraceEvent {
  name: string;
  ts: number;
  dur?: number;
  pid: number;
  tid: number;
  cat: string;
  args?: { name?: string };
}

function chromium(events: readonly TraceEvent[]) {
  const mark = events.find((e) => e.name === "build" && e.cat.includes("user_timing"));
  if (!mark) throw new Error("The build action is missing. Record from navigation through the end of the soak.");
  const main = events.find((e) => e.pid === mark.pid && e.name === "thread_name" && e.args?.name === "CrRendererMain");
  if (!main) throw new Error("The trace is missing renderer thread names");
  const intervals: Interval[] = [];
  for (const e of events) {
    if (e.pid !== main.pid || e.tid !== main.tid || !e.dur) continue;
    if (e.name.endsWith("RunTask") || e.name === "MinorGC" || e.name === "MajorGC")
      intervals.push({ name: e.name, at: e.ts / 1000, ms: e.dur / 1000 });
  }
  return { intervals, start: mark.ts / 1000 - 10_000 };
}

type Marker = [number, number | null, number | null, number, number, { name?: string | number } | null];
interface Thread {
  name: string;
  stringTable: string[];
  markers: { data: Marker[] };
}
interface Gecko {
  threads: Thread[];
  processes?: Gecko[];
}
const GECKO_MARKS = new Set(["Awake", "RefreshDriverTick", "GCMinor", "GCSlice"]);

function gecko(profile: Gecko): { intervals: Interval[]; start: number } | null {
  const main = profile.threads.find((t) => t.name === "GeckoMain");
  if (main) {
    const names = main.stringTable;
    const markers = main.markers.data;
    const action = markers.find(([n, , , , , data]) => {
      const name = data?.name;
      return names[n] === "UserTiming" && (name === "build" || (typeof name === "number" && names[name] === "build"));
    });
    if (action && action[1] !== null) return { intervals: spans(main), start: action[1] - 10_000 };
  }
  for (const child of profile.processes ?? []) {
    const found = gecko(child);
    if (found) return found;
  }
  return null;
}

/** Gecko stores completed intervals together or as separate start and end markers. */
function spans(thread: Thread): Interval[] {
  const starts = new Map<string, number[]>();
  const intervals: Interval[] = [];
  for (const [n, at, end, phase] of thread.markers.data) {
    const name = thread.stringTable[n];
    if (!name || !GECKO_MARKS.has(name)) continue;
    if (phase === 2 && at !== null) {
      const stack = starts.get(name) ?? [];
      stack.push(at);
      starts.set(name, stack);
    }
    const from = phase === 3 ? starts.get(name)?.pop() : at;
    if ((phase === 1 || phase === 3) && from !== undefined && from !== null && end !== null)
      intervals.push({ name, at: from, ms: end - from });
  }
  return intervals;
}

const [path] = argv.slice(2);
if (!path) throw new Error("bun apps/works/review/tasks.ts <native-profile.json>");
const source: Gecko | { traceEvents: TraceEvent[] } | TraceEvent[] = await Bun.file(path).json();
const run = Array.isArray(source)
  ? chromium(source)
  : "traceEvents" in source
    ? chromium(source.traceEvents)
    : gecko(source);
if (!run)
  throw new Error("The exercise's build marker is missing. Increase the browser profiler's buffer and record again.");
for (const { name, at, ms } of run.intervals) {
  if (ms > 16 || name.includes("GC")) console.log(JSON.stringify({ name, second: (at - run.start) / 1000, ms }));
}

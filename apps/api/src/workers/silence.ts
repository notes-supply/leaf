// The serving loop and its logger may both be stuck. Keep both the minute
// samples and the silence warnings on this worker, writing directly to stdout.
import { readdirSync, readFileSync, writeSync } from "node:fs";
import { clearTimeout, setInterval, setTimeout } from "node:timers";
import { parentPort } from "node:worker_threads";

function read(path: string) {
  try {
    return readFileSync(path, "utf8").trim();
  } catch {
    return "";
  }
}

function bytes(file: string) {
  const value = read(`/sys/fs/cgroup/memory.${file}`);
  return /^\d+$/.test(value) ? Number(value) : null;
}

function tasks() {
  const threads = new Map<number, { name: string; ticks: number; start: string }>();
  try {
    for (const id of readdirSync("/proc/self/task")) {
      const stat = read(`/proc/self/task/${id}/stat`);
      // comm may contain blanks and parentheses. The tail starts at field 3.
      const end = stat.lastIndexOf(")");
      const name = stat.slice(stat.indexOf("(") + 1, end);
      const fields = stat.slice(end + 2).split(" ");
      const start = fields[19];
      const ticks = Number(fields[11]) + Number(fields[12]);
      if (!start || !Number.isFinite(ticks)) continue;
      if (name) threads.set(Number(id), { name, ticks, start });
    }
  } catch {
    // Still report the silence on a host without procfs.
  }
  return { at: performance.now(), cpu: process.cpuUsage(), threads };
}

type Sample = ReturnType<typeof tasks>;
type Activity = Map<string, { tid: number; name: string; cpuMs: number }>;

function record(before: Sample, now: Sample, activity: Activity) {
  for (const [tid, { name, ticks, start }] of now.threads) {
    const prior = before.threads.get(tid);
    // Linux exposes utime + stime in USER_HZ (100 ticks/s on Leaf's hosts).
    const cpuMs = (ticks - (prior?.start === start ? prior.ticks : 0)) * 10;
    activity.set(`${tid}:${start}`, { tid, name, cpuMs });
  }
}

function report(message: "memory_sample" | "serving_silent" | "heap_stalled", detail: object) {
  const annotations = {
    rss: process.memoryUsage.rss(),
    current: bytes("current"),
    peak: bytes("peak"),
    limit: bytes("max"),
    servingTid: process.pid,
    ...detail,
  };
  const level = message === "memory_sample" ? "INFO" : "WARN";
  const line = { timestamp: new Date().toISOString(), level, message, annotations };
  try {
    writeSync(1, JSON.stringify(line) + "\n");
  } catch {
    // A full log pipe must not stop the next sample.
  }
}

function sampleMemory(beat: number) {
  let before = tasks();
  report("memory_sample", { uptime: Math.floor(process.uptime()) });
  const activity: Activity = new Map();
  let samples = 0;
  setInterval(() => {
    const now = tasks();
    // Update from the same baseline every five seconds so a worker that
    // exits during the minute still contributes its last observed CPU time.
    record(before, now, activity);
    if (++samples < 12) return;
    // The process total also covers work between polls, including threads we missed entirely.
    const cpuUs = now.cpu.user + now.cpu.system - before.cpu.user - before.cpu.system;
    report("memory_sample", {
      uptime: Math.floor(process.uptime()),
      intervalMs: Math.round(now.at - before.at),
      processCpuMs: Math.round(cpuUs / 1000),
      threads: [...activity.values()].toSorted((a, b) => b.cpuMs - a.cpuMs).slice(0, 5),
    });
    before = now;
    activity.clear();
    samples = 0;
  }, 2 * beat);
}

interface HeapReading {
  readonly heapUsed: number;
  readonly heapTotal: number;
}

// Bun updates heapUsed at the end of a collection. An idle heap can stay
// unchanged indefinitely. Look for new capacity while that number stands still.
function watchHeap(beat: number) {
  let first: HeapReading | undefined;
  let since = 0;
  let reported = false;
  return (reading: HeapReading, at: number) => {
    if (!first || first.heapUsed !== reading.heapUsed) {
      first = reading;
      since = at;
      reported = false;
      return;
    }
    if (reported || at - since < 4 * beat) return;
    const growth = reading.heapTotal - first.heapTotal;
    // Ordinary gaps can add tens of MiB. Keep watching through those gaps:
    // alert once when one unchanged reading spans a surge's worth of growth.
    if (growth < 150 * 1024 * 1024) return;
    reported = true;
    report("heap_stalled", { ...reading, growth, unchangedMs: Math.round(at - since) });
  };
}

function listen(port: NonNullable<typeof parentPort>, beat: number) {
  sampleMemory(beat);
  const observe = watchHeap(beat);
  let lastPong = performance.now();
  let timer: ReturnType<typeof setTimeout>;
  function ping() {
    port.postMessage("ping");
    // Keep a separate baseline for silence. Report at ten seconds, then every five.
    timer = setTimeout(() => {
      let before = tasks();
      function tick() {
        const now = tasks();
        const activity: Activity = new Map();
        record(before, now, activity);
        report("serving_silent", {
          silentMs: Math.round(now.at - lastPong),
          intervalMs: Math.round(now.at - before.at),
          threads: [...activity.values()],
        });
        before = now;
        timer = setTimeout(tick, 2 * beat);
      }
      timer = setTimeout(tick, 2 * beat);
    }, beat);
  }
  port.on("message", (reading: HeapReading) => {
    lastPong = performance.now();
    clearTimeout(timer);
    timer = setTimeout(ping, beat);
    observe(reading, lastPong);
  });
  timer = setTimeout(ping, beat);
}

if (parentPort) listen(parentPort, Number(process.argv.at(-1)));

// The serving loop and its logger may both be stuck. Only this worker reads procfs
// and writes the warning, and only after a ping has gone unanswered.
import { readdirSync, readFileSync, writeSync } from "node:fs";
import { clearTimeout, setTimeout } from "node:timers";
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
      const path = `/proc/self/task/${id}`;
      const stat = read(`${path}/stat`);
      // comm may contain blanks and parentheses. The tail starts at field 3.
      const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
      const start = fields[19];
      const ticks = Number(fields[11]) + Number(fields[12]);
      if (!start || !Number.isFinite(ticks)) continue;
      const name = read(`${path}/comm`);
      if (name) threads.set(Number(id), { name, ticks, start });
    }
  } catch {
    // Still report the silence on a host without procfs.
  }
  return { at: performance.now(), threads };
}

function report(lastPong: number, before: ReturnType<typeof tasks>) {
  const now = tasks();
  const threads = Array.from(now.threads, ([tid, { name, ticks, start }]) => {
    const prior = before.threads.get(tid);
    // Linux exposes utime + stime in USER_HZ (100 ticks/s on Leaf's hosts).
    const cpuMs = (ticks - (prior?.start === start ? prior.ticks : 0)) * 10;
    return { tid, name, cpuMs };
  });
  const annotations = {
    silentMs: Math.round(now.at - lastPong),
    intervalMs: Math.round(now.at - before.at),
    rss: process.memoryUsage.rss(),
    current: bytes("current"),
    peak: bytes("peak"),
    limit: bytes("max"),
    servingTid: process.pid,
    threads,
  };
  const line = { timestamp: new Date().toISOString(), level: "WARN", message: "serving_silent", annotations };
  try {
    writeSync(1, JSON.stringify(line) + "\n");
  } catch {
    // A full log pipe must not stop the next sample.
  }
  return now;
}

function listen(port: NonNullable<typeof parentPort>, beat: number) {
  let lastPong = performance.now();
  let timer: ReturnType<typeof setTimeout>;
  function ping() {
    port.postMessage("ping");
    // Take the baseline five seconds after the last pong. No files are read
    // on a healthy server. Report at ten seconds, then every five.
    timer = setTimeout(() => {
      let before = tasks();
      function tick() {
        before = report(lastPong, before);
        timer = setTimeout(tick, 2 * beat);
      }
      timer = setTimeout(tick, 2 * beat);
    }, beat);
  }
  port.on("message", () => {
    lastPong = performance.now();
    clearTimeout(timer);
    timer = setTimeout(ping, beat);
  });
  timer = setTimeout(ping, beat);
}

if (parentPort) listen(parentPort, Number(process.argv.at(-1)));

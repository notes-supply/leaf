/* oxlint-disable no-await-in-loop -- browser startup and readiness polling are sequential */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const errMsg = (err: Record<string, unknown>): string =>
  typeof err.message === "string" ? err.message : JSON.stringify(err);

export function machineLoad(): string {
  try {
    return readFileSync("/proc/loadavg", "utf8").trim().split(/\s+/).slice(0, 3).join(" ");
  } catch {
    return "n/a";
  }
}

export interface PercentileStats {
  readonly n: number;
  readonly sumMs: number;
  readonly median: number;
  readonly p95: number;
  readonly p99: number;
  readonly worst: number;
}

export interface CallStats {
  readonly count: number;
  readonly totalMs: number;
  readonly maxMs: number;
  readonly over16: number;
  readonly over33: number;
}

export interface LoafEntry {
  readonly at: number;
  readonly dur: number;
  readonly block: number;
  readonly scripts: string;
}

export interface ProbeSnapshot {
  readonly wallMs: number;
  readonly rafCount: number;
  readonly fps: number;
  readonly work: PercentileStats;
  readonly gap: PercentileStats;
  readonly workOver16: number;
  readonly workOver33: number;
  readonly gapOver20: number;
  readonly gapOver34: number;
  readonly gapOver50: number;
  readonly msPerSec: number;
  readonly allocBytesPerFrame: {
    readonly median: number;
    readonly mean: number;
    readonly samples: number;
    readonly gcDrops: number;
  };
  readonly ws: CallStats;
  readonly sse: CallStats;
  readonly timers: CallStats;
  readonly loaf: readonly LoafEntry[];
  readonly longTasks: readonly { readonly at: number; readonly dur: number }[];
  readonly worstFrames: readonly { readonly at: number; readonly workMs: number; readonly gapMs: number }[];
}

export interface TraceTask {
  readonly durMs: number;
  readonly threadMs: number;
  readonly tsMs: number;
  readonly top: string;
}

export interface TraceSummary {
  readonly wallMs: number;
  readonly taskCount: number;
  readonly totalWallMs: number;
  readonly totalThreadMs: number;
  readonly mainMsPerSec: number;
  readonly over16: number;
  readonly over33: number;
  readonly over50: number;
  readonly worstMs: number;
  readonly gcCount: number;
  readonly gcMs: number;
  readonly topTasks: readonly TraceTask[];
  readonly categories: Readonly<Record<string, number>>;
}

export interface CpuProfileEntry {
  readonly fn: string;
  readonly selfMs: number;
  readonly hits: number;
}

export interface MetricsDelta {
  readonly wallMs: number;
  readonly taskMs: number;
  readonly scriptMs: number;
  readonly layoutMs: number;
  readonly styleMs: number;
  readonly layouts: number;
  readonly styles: number;
  readonly heapMb: number;
  readonly nodes: number;
  readonly taskMsPerSec: number;
}

export interface ProbeTab {
  readonly browser: "chromium" | "firefox";
  readonly pid: number;
  readonly errors: string[];
  readonly consoleLogs: string[];
  eval<T = unknown>(expression: string): Promise<T>;
  go(url: string, readyExpr?: string, timeoutMs?: number): Promise<number>;
  size(w: number, h: number, dpr?: number, mobile?: boolean): Promise<void>;
  screenshot(): Promise<Buffer>;
  setFocused(on: boolean): Promise<void>;
  setThrottle(rate: number): Promise<void>;
  click(x: number, y: number): Promise<void>;
  move(x: number, y: number): Promise<void>;
  key(k: string): Promise<void>;
  /** Holds a key down until `keyUp`. */
  keyDown(k: string): Promise<void>;
  keyUp(k: string): Promise<void>;
  resetProbe(): Promise<void>;
  readProbe(): Promise<ProbeSnapshot>;
  measureMetrics<T>(fn: () => Promise<T>): Promise<{ result: T; metrics: MetricsDelta | null }>;
  trace<T>(fn: () => Promise<T>, minTaskMs?: number): Promise<{ result: T; trace: TraceSummary | null }>;
  cpuProfile<T>(fn: () => Promise<T>): Promise<{ result: T; top: readonly CpuProfileEntry[] }>;
  /** Where the page allocated while `fn` ran: bytes sampled by the function that allocated them (Chromium only). */
  allocProfile<T>(fn: () => Promise<T>): Promise<{ result: T; top: readonly AllocEntry[] }>;
  close(): Promise<void>;
}

export interface AllocEntry {
  readonly fn: string;
  readonly kb: number;
}

export const PROBE_INIT = String.raw`(() => {
  if (window.__perf) return;
  // Each AudioContext the page makes (when, and how long making it held the thread) and each sound it starts.
  window.__perfAudio = { made: [], started: 0, contexts: [], inputs: { keydown: 0, pointerdown: 0 }, inputAt: 0, soundAt: 0 };
  for (const kind of ["keydown", "pointerdown"])
    addEventListener(kind, (e) => {
      if (!e.isTrusted) return;
      window.__perfAudio.inputs[kind]++;
      if (!window.__perfAudio.inputAt) window.__perfAudio.inputAt = performance.now();
    }, { capture: true });
  if (window.AudioContext && window.AudioScheduledSourceNode) {
    const Real = window.AudioContext;
    window.AudioContext = class extends Real {
      constructor(...args) {
        const t = performance.now();
        super(...args);
        window.__perfAudio.made.push({ at: Math.round(t), ms: Math.round((performance.now() - t) * 10) / 10 });
        window.__perfAudio.contexts.push(this);
      }
    };
    const start = AudioScheduledSourceNode.prototype.start;
    AudioScheduledSourceNode.prototype.start = function (...args) {
      window.__perfAudio.started++;
      const a = window.__perfAudio;
      if (a.inputAt && !a.soundAt) a.soundAt = performance.now();
      return start.apply(this, args);
    };
  }
  const origHasFocus = Document.prototype.hasFocus;
  window.__perfFocus = true;
  Document.prototype.hasFocus = function () {
    return window.__perfFocus === null ? origHasFocus.call(this) : Boolean(window.__perfFocus);
  };

  const MAX_SAMPLES = 30000;
  let startedAt = performance.now();
  let rafCount = 0;
  let lastFrameTs = 0;
  let curTs = -1;
  let curWork = 0;
  let prevHeap = 0;
  let allocEnabled = false;
  let allocCount = 0;
  let gcDrops = 0;

  const workArr = new Float64Array(MAX_SAMPLES);
  const gapArr = new Float64Array(MAX_SAMPLES);
  const allocArr = new Float64Array(MAX_SAMPLES);
  let workLen = 0;
  let gapLen = 0;
  let workSum = 0;
  let workOver16 = 0;
  let workOver33 = 0;
  let gapOver20 = 0;
  let gapOver34 = 0;
  let gapOver50 = 0;
  let worstFrames = [];

  const mkCall = () => ({ count: 0, totalMs: 0, maxMs: 0, over16: 0, over33: 0 });
  let wsStats = mkCall();
  let sseStats = mkCall();
  let timerStats = mkCall();
  let loaf = [];
  let longTasks = [];

  const recordCall = (s, ms) => {
    s.count++;
    s.totalMs += ms;
    if (ms > s.maxMs) s.maxMs = ms;
    if (ms > 16) s.over16++;
    if (ms > 33) s.over33++;
  };

  const memNow = () => {
    const m = performance && performance.memory;
    return m && typeof m.usedJSHeapSize === "number" ? m.usedJSHeapSize : 0;
  };

  const commitFrame = (ts, workMs) => {
    rafCount++;
    workSum += workMs;
    if (workLen < MAX_SAMPLES) workArr[workLen++] = workMs;
    if (workMs > 16) workOver16++;
    if (workMs > 33) workOver33++;
    let gapMs = 0;
    if (lastFrameTs > 0) {
      gapMs = ts - lastFrameTs;
      if (gapLen < MAX_SAMPLES) gapArr[gapLen++] = gapMs;
      if (gapMs > 20) gapOver20++;
      if (gapMs > 34) gapOver34++;
      if (gapMs > 50) gapOver50++;
    }
    lastFrameTs = ts;
    if (workMs > 12 || gapMs > 25) {
      worstFrames.push({ at: Math.round(ts - startedAt), workMs: Math.round(workMs * 100) / 100, gapMs: Math.round(gapMs * 100) / 100 });
      if (worstFrames.length > 40) {
        worstFrames.sort((a, b) => Math.max(b.workMs, b.gapMs) - Math.max(a.workMs, a.gapMs));
        worstFrames.length = 25;
      }
    }
    if (allocEnabled) {
      const h = memNow();
      if (h > 0 && prevHeap > 0) {
        const dh = h - prevHeap;
        if (dh >= 0) {
          if (allocCount < MAX_SAMPLES) allocArr[allocCount++] = dh;
        } else {
          gcDrops++;
        }
      }
      if (h > 0) prevHeap = h;
    }
  };

  const origRaf = window.requestAnimationFrame.bind(window);
  let framePending = 0;
  let frameWorkAccum = 0;
  window.requestAnimationFrame = (cb) => {
    return origRaf((ts) => {
      if (ts !== curTs) {
        if (curTs >= 0 && framePending === 0) commitFrame(curTs, curWork);
        curTs = ts;
        curWork = 0;
        frameWorkAccum = 0;
      }
      framePending++;
      const t0 = performance.now();
      try {
        cb(ts);
      } finally {
        const dt = performance.now() - t0;
        curWork += dt;
        frameWorkAccum += dt;
        framePending--;
        if (framePending === 0) {
          commitFrame(ts, curWork);
          curTs = -1;
          curWork = 0;
        }
      }
    });
  };

  const origSetTimeout = window.setTimeout.bind(window);
  window.setTimeout = (fn, ms, ...args) => {
    if (typeof fn !== "function") return origSetTimeout(fn, ms, ...args);
    return origSetTimeout((...a) => {
      const t0 = performance.now();
      try { return fn(...a); } finally { recordCall(timerStats, performance.now() - t0); }
    }, ms, ...args);
  };

  const origSetInterval = window.setInterval.bind(window);
  window.setInterval = (fn, ms, ...args) => {
    if (typeof fn !== "function") return origSetInterval(fn, ms, ...args);
    return origSetInterval((...a) => {
      const t0 = performance.now();
      try { return fn(...a); } finally { recordCall(timerStats, performance.now() - t0); }
    }, ms, ...args);
  };

  const wrapTarget = (Ctor, stats) => {
    if (!Ctor || !Ctor.prototype) return;
    const origAdd = Ctor.prototype.addEventListener;
    const wrapped = new WeakMap();
    Ctor.prototype.addEventListener = function (type, listener, options) {
      if (type !== "message" || typeof listener !== "function") return origAdd.call(this, type, listener, options);
      let w = wrapped.get(listener);
      if (!w) {
        w = function (ev) {
          const t0 = performance.now();
          try { return listener.call(this, ev); } finally { recordCall(stats, performance.now() - t0); }
        };
        wrapped.set(listener, w);
      }
      return origAdd.call(this, type, w, options);
    };
  };
  wrapTarget(window.WebSocket, wsStats);
  wrapTarget(window.EventSource, sseStats);

  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        const scripts = (e.scripts || []).slice(0, 3)
          .map((s) => (s.sourceFunctionName || s.invoker || "anon") + "@" + Math.round(s.duration) + "ms")
          .join(", ");
        loaf.push({
          at: Math.round(e.startTime - startedAt),
          dur: Math.round(e.duration * 10) / 10,
          block: Math.round((e.blockingDuration || 0) * 10) / 10,
          scripts,
        });
        if (loaf.length > 200) loaf.shift();
      }
    }).observe({ type: "long-animation-frame", buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        longTasks.push({ at: Math.round(e.startTime - startedAt), dur: Math.round(e.duration * 10) / 10 });
        if (longTasks.length > 200) longTasks.shift();
      }
    }).observe({ type: "longtask", buffered: true });
  } catch {}

  const pct = (arr, len, sum) => {
    if (len === 0) return { n: 0, sumMs: 0, median: 0, p95: 0, p99: 0, worst: 0 };
    const copy = Array.from(arr.subarray(0, len)).sort((a, b) => a - b);
    const at = (p) => Math.round((copy[Math.min(len - 1, Math.floor(len * p))] || 0) * 100) / 100;
    return {
      n: len,
      sumMs: Math.round(sum * 100) / 100,
      median: at(0.5),
      p95: at(0.95),
      p99: at(0.99),
      worst: Math.round((copy[len - 1] || 0) * 100) / 100,
    };
  };

  window.__perf = {
    setAlloc(on) {
      allocEnabled = Boolean(on);
      prevHeap = allocEnabled ? memNow() : 0;
      allocCount = 0;
      gcDrops = 0;
    },
    readAlloc() {
      const allocSlice = Array.from(allocArr.subarray(0, allocCount)).sort((a, b) => a - b);
      const allocMean = allocCount > 0 ? allocSlice.reduce((a, b) => a + b, 0) / allocCount : 0;
      const allocMed = allocCount > 0 ? allocSlice[Math.floor(allocCount * 0.5)] : 0;
      return {
        median: Math.round(allocMed),
        mean: Math.round(allocMean),
        samples: allocCount,
        gcDrops,
      };
    },
    reset() {
      startedAt = performance.now();
      rafCount = 0;
      lastFrameTs = 0;
      curTs = -1;
      curWork = 0;
      prevHeap = allocEnabled ? memNow() : 0;
      allocCount = 0;
      gcDrops = 0;
      workLen = 0;
      gapLen = 0;
      workSum = 0;
      workOver16 = 0;
      workOver33 = 0;
      gapOver20 = 0;
      gapOver34 = 0;
      gapOver50 = 0;
      worstFrames = [];
      Object.assign(wsStats, mkCall());
      Object.assign(sseStats, mkCall());
      Object.assign(timerStats, mkCall());
      loaf.length = 0;
      longTasks.length = 0;
    },
    read() {
      const wallMs = Math.max(1, performance.now() - startedAt);
      const allocSlice = Array.from(allocArr.subarray(0, allocCount)).sort((a, b) => a - b);
      const allocMean = allocCount > 0 ? allocSlice.reduce((a, b) => a + b, 0) / allocCount : 0;
      const allocMed = allocCount > 0 ? allocSlice[Math.floor(allocCount * 0.5)] : 0;
      const totalJsMs = workSum + wsStats.totalMs + sseStats.totalMs + timerStats.totalMs;
      return {
        wallMs: Math.round(wallMs),
        rafCount,
        fps: Math.round((rafCount * 10000) / wallMs) / 10,
        work: pct(workArr, workLen, workSum),
        gap: pct(gapArr, gapLen, gapLen > 0 ? wallMs : 0),
        workOver16,
        workOver33,
        gapOver20,
        gapOver34,
        gapOver50,
        msPerSec: Math.round(((totalJsMs * 1000) / wallMs) * 100) / 100,
        allocBytesPerFrame: {
          median: Math.round(allocMed),
          mean: Math.round(allocMean),
          samples: allocCount,
          gcDrops,
        },
        ws: { ...wsStats, totalMs: Math.round(wsStats.totalMs * 100) / 100, maxMs: Math.round(wsStats.maxMs * 100) / 100 },
        sse: { ...sseStats, totalMs: Math.round(sseStats.totalMs * 100) / 100, maxMs: Math.round(sseStats.maxMs * 100) / 100 },
        timers: { ...timerStats, totalMs: Math.round(timerStats.totalMs * 100) / 100, maxMs: Math.round(timerStats.maxMs * 100) / 100 },
        loaf: loaf.slice(-30),
        longTasks: longTasks.slice(-30),
        worstFrames: worstFrames.slice().sort((a, b) => Math.max(b.workMs, b.gapMs) - Math.max(a.workMs, a.gapMs)).slice(0, 10),
      };
    },
  };
})();`;

const PROBE_INIT_CLEAN = PROBE_INIT;

interface RawTraceEvent {
  readonly ph?: string;
  readonly name?: string;
  readonly cat?: string;
  readonly pid?: number;
  readonly tid?: number;
  readonly ts?: number;
  readonly dur?: number;
  readonly tdur?: number;
  readonly args?: Record<string, unknown>;
}

class TraceCollector {
  private readonly mainThreads = new Set<string>();
  private readonly children: {
    readonly key: string;
    readonly ts: number;
    readonly end: number;
    readonly dur: number;
    readonly label: string;
  }[] = [];
  private readonly tasks: { readonly key: string; readonly ts: number; readonly dur: number; readonly tdur: number }[] =
    [];
  private readonly catsByThread = new Map<string, Map<string, number>>();
  private readonly gcs: { readonly key: string; readonly dur: number }[] = [];
  private readonly minTaskMs: number;

  constructor(minTaskMs: number) {
    this.minTaskMs = minTaskMs;
  }

  add(events: readonly unknown[]): void {
    for (const raw of events) {
      if (!isRecord(raw)) continue;
      const e = raw as RawTraceEvent;
      const pid = typeof e.pid === "number" ? e.pid : -1;
      const tid = typeof e.tid === "number" ? e.tid : -1;
      const key = `${pid}:${tid}`;
      if (e.ph === "M" && e.name === "thread_name" && isRecord(e.args) && e.args.name === "CrRendererMain") {
        this.mainThreads.add(key);
        continue;
      }
      if (e.ph !== "X" || typeof e.dur !== "number" || typeof e.ts !== "number") continue;
      const name = typeof e.name === "string" ? e.name : "";
      if (
        name === "RunTask" ||
        name === "ThreadControllerImpl::RunTask" ||
        name === "BlinkScheduler_PerformMicrotaskCheckpoint"
      ) {
        const tdur = typeof e.tdur === "number" ? e.tdur : e.dur;
        this.tasks.push({ key, ts: e.ts, dur: e.dur, tdur });
        continue;
      }
      if (
        name === "EvaluateScript" ||
        name === "EvaluateModule" ||
        name === "v8.evaluateModule" ||
        name === "RunMicrotasks" ||
        name === "V8.RunMicrotasks" ||
        name === "FunctionCall" ||
        name === "FireAnimationFrame" ||
        name === "TimerFire" ||
        name === "UpdateLayoutTree" ||
        name === "Layout" ||
        name === "Paint" ||
        name === "CompositeLayers" ||
        name === "RasterTask" ||
        name === "MinorGC" ||
        name === "MajorGC" ||
        name === "EventDispatch" ||
        name === "v8.compile" ||
        name === "ParseHTML" ||
        name === "ResourceSendRequest" ||
        name === "WebSocketReceive" ||
        name.startsWith("V8.GC")
      ) {
        if (name === "MinorGC" || name === "MajorGC") this.gcs.push({ key, dur: e.dur });
        let cmap = this.catsByThread.get(key);
        if (!cmap) {
          cmap = new Map();
          this.catsByThread.set(key, cmap);
        }
        cmap.set(name, (cmap.get(name) ?? 0) + e.dur / 1000);
        if (e.dur >= 1000) {
          let extra = "";
          const data = isRecord(e.args) && isRecord(e.args.data) ? e.args.data : null;
          if (data) {
            if (typeof data.functionName === "string" && data.functionName !== "") extra = `:${data.functionName}`;
            else if (typeof data.url === "string" && data.url !== "") extra = `:${data.url.split("/").at(-1)}`;
            else if (typeof data.type === "string") extra = `:${data.type}`;
          }
          this.children.push({ key, ts: e.ts, end: e.ts + e.dur, dur: e.dur, label: `${name}${extra}` });
        }
      }
    }
  }

  finish(wallMs: number): TraceSummary {
    const keep = (k: string): boolean => this.mainThreads.size === 0 || this.mainThreads.has(k);
    let taskCount = 0;
    let totalWallUs = 0;
    let totalThreadUs = 0;
    let over16 = 0;
    let over33 = 0;
    let over50 = 0;
    let worstUs = 0;
    let minTs = Infinity;
    const longTasks: { readonly key: string; readonly ts: number; readonly dur: number; readonly tdur: number }[] = [];
    const byKey = new Map<
      string,
      { readonly key: string; readonly ts: number; readonly dur: number; readonly tdur: number }[]
    >();
    for (const t of this.tasks) {
      if (!keep(t.key)) continue;
      let list = byKey.get(t.key);
      if (!list) {
        list = [];
        byKey.set(t.key, list);
      }
      list.push(t);
    }
    for (const list of byKey.values()) {
      list.sort((a, b) => a.ts - b.ts || b.dur - a.dur);
      let curEnd = -1;
      for (const t of list) {
        if (t.ts + t.dur <= curEnd) continue;
        curEnd = Math.max(curEnd, t.ts + t.dur);
        taskCount++;
        totalWallUs += t.dur;
        totalThreadUs += t.tdur;
        if (t.ts < minTs) minTs = t.ts;
        if (t.dur > worstUs) worstUs = t.dur;
        if (t.dur >= 16_000) over16++;
        if (t.dur >= 33_000) over33++;
        if (t.dur >= 50_000) over50++;
        if (t.dur >= this.minTaskMs * 1000) longTasks.push(t);
      }
    }
    const sorted = longTasks.toSorted((a, b) => b.dur - a.dur).slice(0, 15);
    const originTs = Number.isFinite(minTs) ? minTs : 0;
    const topTasks: TraceTask[] = sorted.map((t) => {
      const end = t.ts + t.dur;
      const inside = this.children
        .filter((c) => c.key === t.key && c.ts >= t.ts && c.end <= end + 50)
        .toSorted((a, b) => b.dur - a.dur)
        .slice(0, 3)
        .map((c) => `${c.label}(${(c.dur / 1000).toFixed(1)}ms)`);
      return {
        durMs: Math.round((t.dur / 1000) * 100) / 100,
        threadMs: Math.round((t.tdur / 1000) * 100) / 100,
        tsMs: Math.round((t.ts - originTs) / 1000),
        top: inside.join(", ") || "other",
      };
    });
    const mergedCats = new Map<string, number>();
    for (const [k, cmap] of this.catsByThread) {
      if (!keep(k)) continue;
      for (const [name, ms] of cmap) mergedCats.set(name, (mergedCats.get(name) ?? 0) + ms);
    }
    const cats: Record<string, number> = {};
    for (const [k, v] of [...mergedCats.entries()].toSorted((a, b) => b[1] - a[1]).slice(0, 12)) {
      cats[k] = Math.round(v * 100) / 100;
    }
    const safeWall = Math.max(1, wallMs);
    return {
      wallMs: Math.round(wallMs),
      taskCount,
      totalWallMs: Math.round((totalWallUs / 1000) * 100) / 100,
      totalThreadMs: Math.round((totalThreadUs / 1000) * 100) / 100,
      mainMsPerSec: Math.round((((totalThreadUs / 1000) * 1000) / safeWall) * 100) / 100,
      over16,
      over33,
      over50,
      worstMs: Math.round((worstUs / 1000) * 100) / 100,
      gcCount: this.gcs.filter((g) => keep(g.key)).length,
      gcMs: Math.round(this.gcs.filter((g) => keep(g.key)).reduce((n, g) => n + g.dur / 1000, 0) * 100) / 100,
      topTasks,
      categories: cats,
    };
  }
}

function summarizeCpuProfile(profile: unknown): CpuProfileEntry[] {
  if (
    !isRecord(profile) ||
    !Array.isArray(profile.nodes) ||
    !Array.isArray(profile.samples) ||
    !Array.isArray(profile.timeDeltas)
  ) {
    return [];
  }
  const byId = new Map<number, string>();
  for (const node of profile.nodes) {
    if (!isRecord(node) || typeof node.id !== "number" || !isRecord(node.callFrame)) continue;
    const cf = node.callFrame;
    const fn = typeof cf.functionName === "string" && cf.functionName !== "" ? cf.functionName : "(anon)";
    const url = typeof cf.url === "string" && cf.url !== "" ? (cf.url.split("/").at(-1) ?? cf.url) : "(native)";
    const line = typeof cf.lineNumber === "number" ? cf.lineNumber + 1 : 0;
    byId.set(node.id, `${fn} @ ${url}:${line}`);
  }
  const selfUs = new Map<string, { us: number; hits: number }>();
  const samples = profile.samples as unknown[];
  const deltas = profile.timeDeltas as unknown[];
  for (let i = 0; i < samples.length; i++) {
    const id = samples[i];
    const dt = deltas[i];
    if (typeof id !== "number" || typeof dt !== "number") continue;
    const label = byId.get(id) ?? "(unknown)";
    if (label.startsWith("(idle)") || label.startsWith("(program)")) continue;
    const cur = selfUs.get(label) ?? { us: 0, hits: 0 };
    cur.us += dt;
    cur.hits++;
    selfUs.set(label, cur);
  }
  return [...selfUs.entries()]
    .toSorted((a, b) => b[1].us - a[1].us)
    .slice(0, 15)
    .map(([fn, v]) => ({ fn, selfMs: Math.round((v.us / 1000) * 100) / 100, hits: v.hits }));
}

function summarizeAllocProfile(profile: unknown): AllocEntry[] {
  const bySite = new Map<string, number>();
  // A built-in's bytes go to the page's function that called it.
  const walk = (node: unknown, caller: string): void => {
    if (!isRecord(node)) return;
    const cf = isRecord(node.callFrame) ? node.callFrame : {};
    const fn = typeof cf.functionName === "string" && cf.functionName !== "" ? cf.functionName : "(anon)";
    const url = typeof cf.url === "string" && cf.url !== "" ? (cf.url.split("/").at(-1) ?? cf.url) : "";
    const line = typeof cf.lineNumber === "number" ? cf.lineNumber + 1 : 0;
    const here = url === "" ? `${fn} < ${caller}` : `${fn} @ ${url}:${line}`;
    const self = typeof node.selfSize === "number" ? node.selfSize : 0;
    if (self > 0) bySite.set(here, (bySite.get(here) ?? 0) + self);
    if (Array.isArray(node.children))
      for (const c of node.children) walk(c, url === "" ? caller : `${fn} @ ${url}:${line}`);
  };
  if (isRecord(profile)) walk(profile.head, "(root)");
  return [...bySite.entries()]
    .toSorted((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([fn, bytes]) => ({ fn, kb: Math.round(bytes / 1024) }));
}

// Chromium SingletonSocket fails if TMPDIR exceeds ~70 chars.
function shortTmpRoot(): string {
  const dir = `${homedir()}/.cache/lp`;
  mkdirSync(dir, { recursive: true });
  return dir;
}

// Windows' key codes for the keys the tours hold, which Chromium wants with them.
const VK: Readonly<Record<string, number>> = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };

// Launches headless Chromium and attaches to its own first tab (required so rAF runs).
export async function launchChromium(
  width = 1280,
  height = 760,
  gpuArgs: readonly string[] = ["--use-angle=gl"],
): Promise<ProbeTab> {
  const port = 9450 + Math.floor(Math.random() * 400);
  const tmpRoot = shortTmpRoot();
  const home = `${tmpRoot}/c-${port}-${process.pid}`;
  mkdirSync(`${home}/config`, { recursive: true });
  const browser = Bun.spawn(
    [
      "chromium",
      "--headless=new",
      // Silent: a test browser never plays the game's sounds on the desk it runs beside.
      "--mute-audio",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${home}/profile`,
      "--hide-scrollbars",
      ...gpuArgs,
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
      "--disable-background-timer-throttling",
      "--disable-extensions",
      "--disable-background-networking",
      "--disable-sync",
      "--no-first-run",
      "--enable-precise-memory-info",
      "about:blank",
    ],
    { stdout: "ignore", stderr: "pipe", env: { ...process.env, TMPDIR: tmpRoot, XDG_CONFIG_HOME: `${home}/config` } },
  );
  const stderrText = new Response(browser.stderr).text();
  const kill = (): void => {
    browser.kill();
    rmSync(home, { recursive: true, force: true });
  };
  process.on("exit", kill);

  let browserWsUrl = "";
  let firstTabWsUrl = "";
  for (let i = 0; i < 100 && (!browserWsUrl || !firstTabWsUrl); i++) {
    try {
      const ver: unknown = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
      if (isRecord(ver) && typeof ver.webSocketDebuggerUrl === "string") browserWsUrl = ver.webSocketDebuggerUrl;
      const list: unknown = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      if (Array.isArray(list)) {
        const page = list.find((p) => isRecord(p) && p.type === "page" && typeof p.webSocketDebuggerUrl === "string");
        if (isRecord(page) && typeof page.webSocketDebuggerUrl === "string") firstTabWsUrl = page.webSocketDebuggerUrl;
      }
    } catch {
      await Bun.sleep(100);
    }
  }
  if (!browserWsUrl || !firstTabWsUrl) {
    kill();
    throw new Error(`Chromium did not start:\n${(await stderrText).slice(-1200)}`);
  }

  const ws = new WebSocket(firstTabWsUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  const errors: string[] = [];
  const consoleLogs: string[] = [];
  let pageMsgId = 0;
  const pagePending = new Map<number, { ok: (v: unknown) => void; no: (e: Error) => void }>();
  ws.addEventListener("message", (e) => {
    const msg: unknown = JSON.parse(String(e.data));
    if (!isRecord(msg)) return;
    if (typeof msg.id === "number") {
      const p = pagePending.get(msg.id);
      pagePending.delete(msg.id);
      if (isRecord(msg.error)) p?.no(new Error(errMsg(msg.error)));
      else p?.ok(msg.result);
    } else if (msg.method === "Runtime.exceptionThrown" && isRecord(msg.params)) {
      errors.push(JSON.stringify(msg.params.exceptionDetails).slice(0, 400));
    } else if (msg.method === "Runtime.consoleAPICalled" && isRecord(msg.params)) {
      const type = typeof msg.params.type === "string" ? msg.params.type : "log";
      const args = Array.isArray(msg.params.args)
        ? msg.params.args
            .map((a) => (isRecord(a) && typeof a.value === "string" ? a.value : JSON.stringify(a)))
            .join(" ")
        : "";
      consoleLogs.push(`[${type}] ${args.slice(0, 300)}`);
    } else if (msg.method === "Log.entryAdded" && isRecord(msg.params) && isRecord(msg.params.entry)) {
      const en = msg.params.entry;
      const lvl = typeof en.level === "string" ? en.level : "log";
      const txt = typeof en.text === "string" ? en.text : "";
      consoleLogs.push(`[log:${lvl}] ${txt.slice(0, 300)}`);
    }
  });
  const send = (method: string, params: Record<string, unknown> = {}): Promise<unknown> =>
    new Promise((ok, no) => {
      const id = ++pageMsgId;
      pagePending.set(id, { ok, no });
      ws.send(JSON.stringify({ id, method, params }));
    });

  // Browser socket for Tracing (Tracing.start lives at the browser target in headless Chromium).
  const bws = new WebSocket(browserWsUrl);
  await new Promise((r) => bws.addEventListener("open", r, { once: true }));
  let browserMsgId = 0;
  const browserPending = new Map<number, { ok: (v: unknown) => void; no: (e: Error) => void }>();
  let collector: TraceCollector | null = null;
  let traceDone: (() => void) | null = null;
  bws.addEventListener("message", (e) => {
    const msg: unknown = JSON.parse(String(e.data));
    if (!isRecord(msg)) return;
    if (typeof msg.id === "number") {
      const p = browserPending.get(msg.id);
      browserPending.delete(msg.id);
      if (isRecord(msg.error)) p?.no(new Error(errMsg(msg.error)));
      else p?.ok(msg.result);
    } else if (msg.method === "Tracing.dataCollected" && isRecord(msg.params) && Array.isArray(msg.params.value)) {
      collector?.add(msg.params.value);
    } else if (msg.method === "Tracing.tracingComplete") {
      traceDone?.();
    }
  });
  const sendBrowser = (method: string, params: Record<string, unknown> = {}): Promise<unknown> =>
    new Promise((ok, no) => {
      const id = ++browserMsgId;
      browserPending.set(id, { ok, no });
      bws.send(JSON.stringify({ id, method, params }));
    });

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Log.enable");
  await send("Performance.enable");
  await send("Page.bringToFront");
  await send("Page.addScriptToEvaluateOnNewDocument", { source: PROBE_INIT_CLEAN });
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });

  async function getMetricsMap(): Promise<Map<string, number>> {
    const res = await send("Performance.getMetrics");
    const map = new Map<string, number>();
    if (isRecord(res) && Array.isArray(res.metrics)) {
      for (const m of res.metrics) {
        if (isRecord(m) && typeof m.name === "string" && typeof m.value === "number") map.set(m.name, m.value);
      }
    }
    return map;
  }

  const mouse = async (type: string, x: number, y: number): Promise<void> => {
    await send("Input.dispatchMouseEvent", {
      type,
      x,
      y,
      button: type === "mouseMoved" ? "none" : "left",
      clickCount: 1,
    });
  };

  const tab: ProbeTab = {
    browser: "chromium",
    pid: browser.pid,
    errors,
    consoleLogs,
    async eval<T>(expression: string): Promise<T> {
      const res = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (isRecord(res) && isRecord(res.exceptionDetails)) {
        throw new Error(`Chromium eval failed: ${JSON.stringify(res.exceptionDetails).slice(0, 400)}`);
      }
      const val: unknown = isRecord(res) && isRecord(res.result) ? res.result.value : undefined;
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- caller specifies expected serialized return type from CDP
      return val as T;
    },
    async go(url, readyExpr = "document.readyState === 'complete'", timeoutMs = 45_000): Promise<number> {
      const t0 = performance.now();
      await send("Page.navigate", { url });
      const until = Date.now() + timeoutMs;
      while (Date.now() < until) {
        await Bun.sleep(50);
        try {
          if (await tab.eval<boolean>(`Boolean(${readyExpr})`)) return Math.round(performance.now() - t0);
        } catch {}
      }
      throw new Error(`Chromium never became ready for ${url} (${readyExpr}); errors: ${errors.join(" | ")}`);
    },
    async size(w, h, dpr = 1, mobile = false): Promise<void> {
      await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dpr, mobile });
      await Bun.sleep(150);
    },
    async screenshot(): Promise<Buffer> {
      const r = await send("Page.captureScreenshot", { format: "png" });
      if (!isRecord(r) || typeof r.data !== "string") throw new Error("Chromium screenshot failed");
      return Buffer.from(r.data, "base64");
    },
    async setFocused(on: boolean): Promise<void> {
      await send("Emulation.setFocusEmulationEnabled", { enabled: on });
      await tab.eval(`window.__perfFocus = ${on ? "true" : "false"}`);
    },
    async setThrottle(rate: number): Promise<void> {
      await send("Emulation.setCPUThrottlingRate", { rate });
    },
    async click(x, y): Promise<void> {
      await mouse("mouseMoved", x, y);
      await mouse("mousePressed", x, y);
      await mouse("mouseReleased", x, y);
    },
    async move(x, y): Promise<void> {
      await mouse("mouseMoved", x, y);
    },
    async key(k: string): Promise<void> {
      await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: k, code: k });
      await send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: k });
    },
    async keyDown(k: string): Promise<void> {
      await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: k, code: k, windowsVirtualKeyCode: VK[k] ?? 0 });
    },
    async keyUp(k: string): Promise<void> {
      await send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: k, windowsVirtualKeyCode: VK[k] ?? 0 });
    },
    async resetProbe(): Promise<void> {
      await tab.eval("window.__perf?.reset()");
    },
    async readProbe(): Promise<ProbeSnapshot> {
      return tab.eval<ProbeSnapshot>("window.__perf.read()");
    },
    async measureMetrics<T>(fn: () => Promise<T>): Promise<{ result: T; metrics: MetricsDelta | null }> {
      const before = await getMetricsMap();
      const t0 = performance.now();
      const result = await fn();
      const wallMs = Math.max(1, performance.now() - t0);
      const after = await getMetricsMap();
      const diff = (k: string): number => (after.get(k) ?? 0) - (before.get(k) ?? 0);
      const taskMs = diff("TaskDuration") * 1000;
      return {
        result,
        metrics: {
          wallMs: Math.round(wallMs),
          taskMs: Math.round(taskMs * 100) / 100,
          scriptMs: Math.round(diff("ScriptDuration") * 1000 * 100) / 100,
          layoutMs: Math.round(diff("LayoutDuration") * 1000 * 100) / 100,
          styleMs: Math.round(diff("RecalcStyleDuration") * 1000 * 100) / 100,
          layouts: Math.round(diff("LayoutCount")),
          styles: Math.round(diff("RecalcStyleCount")),
          heapMb: Math.round(((after.get("JSHeapUsedSize") ?? 0) / (1024 * 1024)) * 100) / 100,
          nodes: Math.round(after.get("Nodes") ?? 0),
          taskMsPerSec: Math.round(((taskMs * 1000) / wallMs) * 100) / 100,
        },
      };
    },
    async trace<T>(fn: () => Promise<T>, minTaskMs = 16): Promise<{ result: T; trace: TraceSummary | null }> {
      collector = new TraceCollector(minTaskMs);
      const t0 = performance.now();
      await sendBrowser("Tracing.start", {
        traceConfig: {
          recordMode: "recordContinuously",
          includedCategories: ["toplevel", "devtools.timeline", "v8.execute", "v8.gc"],
        },
        transferMode: "ReportEvents",
      });
      const result = await fn();
      const wallMs = performance.now() - t0;
      const finished = new Promise<void>((r) => {
        traceDone = r;
      });
      await sendBrowser("Tracing.end");
      await finished;
      const summary = collector.finish(wallMs);
      collector = null;
      traceDone = null;
      return { result, trace: summary };
    },
    async cpuProfile<T>(fn: () => Promise<T>): Promise<{ result: T; top: readonly CpuProfileEntry[] }> {
      await send("Profiler.enable");
      await send("Profiler.setSamplingInterval", { interval: 200 });
      await send("Profiler.start");
      const result = await fn();
      const stopped = await send("Profiler.stop");
      await send("Profiler.disable");
      const profile = isRecord(stopped) ? stopped.profile : null;
      // The whole profile, to read as a tree (DevTools opens a .cpuprofile).
      const out = process.env.CPU_PROFILE_OUT;
      if (out) writeFileSync(`${out}-${Date.now()}.cpuprofile`, JSON.stringify(profile));
      return { result, top: summarizeCpuProfile(profile) };
    },
    async allocProfile<T>(fn: () => Promise<T>): Promise<{ result: T; top: readonly AllocEntry[] }> {
      await send("HeapProfiler.enable");
      await send("HeapProfiler.startSampling", {
        samplingInterval: 4096,
        includeObjectsCollectedByMajorGC: true,
        includeObjectsCollectedByMinorGC: true,
      });
      const result = await fn();
      const stopped = await send("HeapProfiler.stopSampling");
      await send("HeapProfiler.disable");
      return { result, top: summarizeAllocProfile(isRecord(stopped) ? stopped.profile : null) };
    },
    async close(): Promise<void> {
      ws.close();
      bws.close();
      browser.kill();
      await browser.exited;
      await Bun.sleep(200);
      rmSync(home, { recursive: true, force: true });
    },
  };
  return tab;
}

// WebDriver's code points for the keys the tours hold.
const BIDI_KEYS: Readonly<Record<string, string>> = {
  ArrowLeft: "\uE012",
  ArrowUp: "\uE013",
  ArrowRight: "\uE014",
  ArrowDown: "\uE015",
};

export async function launchFirefox(width = 1280, height = 760, dpr = 1): Promise<ProbeTab> {
  const port = 9900 + Math.floor(Math.random() * 80);
  const tmpRoot = shortTmpRoot();
  const home = `${tmpRoot}/f-${port}-${process.pid}`;
  mkdirSync(`${home}/profile`, { recursive: true });
  const prefs: Record<string, unknown> = {
    "browser.shell.checkDefaultBrowser": false,
    "datareporting.policy.dataSubmissionEnabled": false,
    "toolkit.telemetry.reportingpolicy.firstRun": false,
    "browser.aboutwelcome.enabled": false,
    "app.update.enabled": false,
    "extensions.update.enabled": false,
    "dom.min_background_timeout_value": 4,
    // Silent: sound is made as ever and played at nothing, so a test browser is never heard on the desk it runs beside.
    "media.volume_scale": "0.0",
    ...(dpr !== 1 ? { "layout.css.devPixelsPerPx": String(dpr) } : {}),
  };
  await Bun.write(
    `${home}/profile/user.js`,
    Object.entries(prefs)
      .map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`)
      .join("\n"),
  );
  const browser = Bun.spawn(
    [
      "firefox",
      "--headless",
      "--no-remote",
      "--profile",
      `${home}/profile`,
      `--remote-debugging-port=${port}`,
      `--width=${Math.round(width * dpr)}`,
      `--height=${Math.round((height + 160) * dpr)}`,
    ],
    { stdout: "ignore", stderr: "pipe", env: { ...process.env, TMPDIR: tmpRoot } },
  );
  const stderrText = new Response(browser.stderr).text();
  const kill = (): void => {
    browser.kill();
    rmSync(home, { recursive: true, force: true });
  };
  process.on("exit", kill);

  let socket: WebSocket | null = null;
  for (let i = 0; i < 150 && !socket; i++) {
    await Bun.sleep(150);
    try {
      const s = new WebSocket(`ws://127.0.0.1:${port}/session`);
      await new Promise((ok, no) => {
        s.addEventListener("open", ok, { once: true });
        s.addEventListener("error", no, { once: true });
      });
      socket = s;
    } catch {}
  }
  if (!socket) {
    kill();
    throw new Error(`Firefox did not start:\n${(await stderrText).slice(-1200)}`);
  }
  const ws = socket;
  const errors: string[] = [];
  const consoleLogs: string[] = [];
  let msgId = 0;
  const pending = new Map<number, (v: unknown) => void>();
  ws.addEventListener("message", (e) => {
    const msg: unknown = JSON.parse(String(e.data));
    if (!isRecord(msg)) return;
    if (typeof msg.id === "number") {
      const fn = pending.get(msg.id);
      pending.delete(msg.id);
      fn?.(msg);
    } else if (msg.method === "log.entryAdded" && isRecord(msg.params)) {
      const lvl = typeof msg.params.level === "string" ? msg.params.level : "log";
      const txt = typeof msg.params.text === "string" ? msg.params.text : "";
      consoleLogs.push(`[${lvl}] ${txt.slice(0, 300)}`);
      if (lvl === "error") errors.push(txt.slice(0, 300));
    }
  });
  const send = (method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> =>
    new Promise((resolve, reject) => {
      const id = ++msgId;
      const timer = setTimeout(() => reject(new Error(`Firefox ${method} timed out`)), 60_000);
      pending.set(id, (v) => {
        clearTimeout(timer);
        resolve(isRecord(v) ? v : {});
      });
      ws.send(JSON.stringify({ id, method, params }));
    });

  await send("session.new", { capabilities: {} });
  await send("session.subscribe", { events: ["log.entryAdded"] });
  const tree = await send("browsingContext.getTree", {});
  const contexts = isRecord(tree.result) && Array.isArray(tree.result.contexts) ? tree.result.contexts : [];
  const first = contexts[0];
  const context = isRecord(first) && typeof first.context === "string" ? first.context : "";
  if (!context) {
    kill();
    throw new Error("Firefox returned no browsingContext");
  }
  await send("browsingContext.setViewport", { context, viewport: { width, height } });
  await send("script.addPreloadScript", { functionDeclaration: `() => { ${PROBE_INIT_CLEAN} }` });

  const tab: ProbeTab = {
    browser: "firefox",
    pid: browser.pid,
    errors,
    consoleLogs,
    async eval<T>(expression: string): Promise<T> {
      const r = await send("script.evaluate", {
        expression: `(async () => JSON.stringify(await (${expression})))()`,
        target: { context },
        awaitPromise: true,
        resultOwnership: "none",
      });
      if (r.type === "error" || (isRecord(r.result) && r.result.type === "exception")) {
        throw new Error(`Firefox eval failed: ${JSON.stringify(r).slice(0, 500)}`);
      }
      const res = isRecord(r.result) && isRecord(r.result.result) ? r.result.result : null;
      const parsed: unknown =
        res && res.type === "string" && typeof res.value === "string" ? JSON.parse(res.value) : undefined;
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- caller specifies expected JSON return type from BiDi
      return parsed as T;
    },
    async go(url, readyExpr = "document.readyState === 'complete'", timeoutMs = 45_000): Promise<number> {
      const t0 = performance.now();
      await send("browsingContext.navigate", { context, url, wait: "none" });
      const until = Date.now() + timeoutMs;
      while (Date.now() < until) {
        await Bun.sleep(80);
        try {
          if (await tab.eval<boolean>(`Boolean(${readyExpr})`)) return Math.round(performance.now() - t0);
        } catch {}
      }
      throw new Error(`Firefox never became ready for ${url} (${readyExpr}); errors: ${errors.join(" | ")}`);
    },
    async size(w, h, scale = 1): Promise<void> {
      await send("browsingContext.setViewport", {
        context,
        viewport: { width: w, height: h },
        devicePixelRatio: scale,
      });
      await Bun.sleep(150);
    },
    async screenshot(): Promise<Buffer> {
      const r = await send("browsingContext.captureScreenshot", { context });
      const res = isRecord(r.result) ? r.result : r;
      if (!isRecord(res) || typeof res.data !== "string")
        throw new Error(`Firefox screenshot failed: ${JSON.stringify(r).slice(0, 300)}`);
      return Buffer.from(res.data, "base64");
    },
    async setFocused(on: boolean): Promise<void> {
      await tab.eval(`window.__perfFocus = ${on ? "true" : "false"}`);
    },
    async setThrottle(): Promise<void> {
      // Firefox runs at 1x.
    },
    async click(x, y): Promise<void> {
      await send("input.performActions", {
        context,
        actions: [
          {
            type: "pointer",
            id: "mouse",
            parameters: { pointerType: "mouse" },
            actions: [
              { type: "pointerMove", x: Math.round(x), y: Math.round(y) },
              { type: "pointerDown", button: 0 },
              { type: "pointerUp", button: 0 },
            ],
          },
        ],
      });
    },
    async move(x, y): Promise<void> {
      await send("input.performActions", {
        context,
        actions: [
          {
            type: "pointer",
            id: "mouse",
            parameters: { pointerType: "mouse" },
            actions: [{ type: "pointerMove", x: Math.round(x), y: Math.round(y) }],
          },
        ],
      });
    },
    async key(k: string): Promise<void> {
      await send("input.performActions", {
        context,
        actions: [
          {
            type: "key",
            id: "kbd",
            actions: [
              { type: "keyDown", value: k },
              { type: "keyUp", value: k },
            ],
          },
        ],
      });
    },
    async keyDown(k: string): Promise<void> {
      await send("input.performActions", {
        context,
        actions: [{ type: "key", id: "kbd", actions: [{ type: "keyDown", value: BIDI_KEYS[k] ?? k }] }],
      });
    },
    async keyUp(k: string): Promise<void> {
      await send("input.performActions", {
        context,
        actions: [{ type: "key", id: "kbd", actions: [{ type: "keyUp", value: BIDI_KEYS[k] ?? k }] }],
      });
    },
    async resetProbe(): Promise<void> {
      await tab.eval("window.__perf?.reset()");
    },
    async readProbe(): Promise<ProbeSnapshot> {
      return tab.eval<ProbeSnapshot>("window.__perf.read()");
    },
    async measureMetrics<T>(fn: () => Promise<T>): Promise<{ result: T; metrics: MetricsDelta | null }> {
      return { result: await fn(), metrics: null };
    },
    async trace<T>(fn: () => Promise<T>): Promise<{ result: T; trace: TraceSummary | null }> {
      return { result: await fn(), trace: null };
    },
    async cpuProfile<T>(fn: () => Promise<T>): Promise<{ result: T; top: readonly CpuProfileEntry[] }> {
      return { result: await fn(), top: [] };
    },
    async allocProfile<T>(fn: () => Promise<T>): Promise<{ result: T; top: readonly AllocEntry[] }> {
      return { result: await fn(), top: [] };
    },
    async close(): Promise<void> {
      ws.close();
      browser.kill();
      await browser.exited;
      await Bun.sleep(250);
      rmSync(home, { recursive: true, force: true });
    },
  };
  return tab;
}

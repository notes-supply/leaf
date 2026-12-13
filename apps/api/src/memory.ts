import { Buffer } from "node:buffer";

import { Reader } from "@sequoia-leaf/factory/bytes.ts";
import { TICK_MS } from "@sequoia-leaf/factory/clock.ts";
import { Clock, Context, Effect, Layer, Metric } from "effect";

import { containerSample, readOnAsk } from "./metrics.ts";
import type { Copies } from "./play/copies.ts";
import type { Copy, Lane } from "./play/lanes.ts";
import { landWorkers } from "./workers/land.ts";

const MiB = 1024 * 1024;
// From here a run of small rises is followed too: it can reach the limit without one 150 MiB step.
const NEAR_LIMIT = 768 * MiB;
const MAX_JOBS = 32;
const INTERVAL = 5_000;
const MINUTE = 60_000;
const cgroup = containerSample("/sys/fs/cgroup");

// The first varint in the saved cells counts pieces. Don't decode a yard or copy a whole
// base64 string when the process is already short of memory.
function pieces(text: string) {
  const prefix = /"cells":"([A-Za-z0-9+/]{2,12})/.exec(text)?.[1];
  if (!prefix) return null;
  const r = new Reader(Buffer.from(prefix, "base64"));
  const n = r.varint();
  return r.over ? null : Math.round(n / 100) * 100;
}

function active(lane: Lane) {
  const job = lane.jobs[0];
  if (!job) return;
  const game = lane.played.id;
  const catchup = lane.catching;
  const text = catchup?.text ?? lane.copy?.text;
  const from = catchup?.from;
  const ticks =
    catchup && from != null && game === "works"
      ? { asked: Math.floor((catchup.until - from) / TICK_MS), done: Math.floor((catchup.at - from) / TICK_MS) }
      : job.ticks?.();
  return {
    game,
    kind: catchup ? "catchup" : job.kind === "batch" ? "command" : job.kind,
    command: job.action ?? null,
    asked: ticks?.asked ?? null,
    done: ticks?.done ?? null,
    bytes: text === undefined ? null : Buffer.byteLength(text),
    pieces: game === "works" && text !== undefined ? pieces(text) : null,
  };
}

export function retained(
  lanes: ReadonlyMap<string, Lane>,
  live: ReadonlyMap<string, { copy: Copy | undefined }>,
  cached: Copies<Copy>,
) {
  const counts = () => {
    let copies = cached.size;
    let textBytes = cached.textBytes;
    const add = ({ copy }: { copy: Copy | undefined }) => {
      if (!copy) return;
      copies++;
      textBytes += Buffer.byteLength(copy.text);
    };
    live.forEach(add);
    lanes.forEach(add);
    return { copies, textBytes, lanes: lanes.size };
  };
  return {
    counts,
    jobs() {
      const jobs = [];
      for (const lane of lanes.values()) {
        const doing = active(lane);
        if (doing) jobs.push(doing);
        if (jobs.length === MAX_JOBS) break;
      }
      return jobs;
    },
  };
}

// One ring per server. Remember only router templates and numbers, never requests, URLs or bodies.
export class Tripwire {
  readonly background = new Map<string, { startedAt: number; running: boolean }>();
  gateway: { since: number; frames: number; bytes: number } | null = null;
  readonly #routes: { route: string; bytes: number | null }[] = [];
  #rising = false;
  #last: number;
  readonly #recent: { at: number; rss: number }[];
  play?: ReturnType<typeof retained>;
  rooms?: () => number;

  constructor(initial: number, at = performance.now()) {
    this.#recent = [{ at, rss: initial }];
    this.#last = initial;
  }

  answered(route: string, bytes: number | null) {
    if (this.#routes.length === 20) this.#routes.shift();
    this.#routes.push({ route, bytes });
  }

  sample(rss: number, at = performance.now()) {
    // Look back to the low point so a short dip doesn't hide a climb between samples.
    let low = rss;
    // Keep twelve intervals, allowing for timer drift but never a whole missed sample.
    for (const point of this.#recent) if (at - point.at < MINUTE + INTERVAL) low = Math.min(low, point.rss);
    if (this.#recent.length === MINUTE / INTERVAL) this.#recent.shift();
    this.#recent.push({ at, rss });
    const minuteGrowth = rss - low;
    const growth = rss - this.#last;
    this.#last = rss;
    this.#rising = growth > 0 && (this.#rising || growth > 150 * MiB || minuteGrowth >= 200 * MiB || rss >= NEAR_LIMIT);
    if (!this.#rising) return;
    const jobs = this.play?.jobs() ?? [];
    const counts = this.play?.counts();
    return {
      rss,
      growth,
      minuteGrowth,
      // Batch copies can show up in this isolate's buffers. This is only a clue to allocations.
      arrayBuffers: process.memoryUsage().arrayBuffers,
      background: Object.fromEntries([...this.background].map(([job, state]) => [job, { ...state }])),
      gateway: this.gateway && {
        ageMs: Math.round(performance.now() - this.gateway.since),
        frames: this.gateway.frames,
        bytes: this.gateway.bytes,
      },
      ...counts,
      rooms: this.rooms?.() ?? 0,
      land: landWorkers.status(),
      jobs,
      omitted: Math.max(0, (counts?.lanes ?? 0) - jobs.length),
      routes: this.#routes.slice(),
    };
  }

  // Observe only. The serving isolate's heap and allocator commit do not measure resident memory.
  check(rss: number) {
    const report = this.sample(rss);
    if (!report) return Effect.void;
    return Effect.flatMap(cgroup, (reading) =>
      Effect.logWarning("memory_surge").pipe(Effect.annotateLogs({ ...report, ...reading })),
    );
  }
}

export const MemoryWatch = Context.Reference<Tripwire | null>("leaf/MemoryWatch", { defaultValue: () => null });

// Each schedule runs one instance of its named job at a time, including retries.
export const background =
  (name: string) =>
  <A, E, R>(run: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const watch = yield* MemoryWatch;
      if (!watch) return yield* run;
      const job = { startedAt: yield* Clock.currentTimeMillis, running: true };
      watch.background.set(name, job);
      return yield* Effect.ensuring(
        run,
        Effect.sync(() => {
          job.running = false;
        }),
      );
    });

export const MemoryLive = Layer.effect(MemoryWatch)(
  Effect.gen(function* () {
    const watch = new Tripwire(process.memoryUsage.rss());
    const check = Effect.suspend(() => watch.check(process.memoryUsage.rss()));
    yield* Effect.forkScoped(Effect.forever(Effect.andThen(Effect.sleep(INTERVAL), check)));
    yield* readOnAsk([
      [Metric.gauge("leaf_play_held_copies"), () => watch.play?.counts().copies ?? 0],
      [Metric.gauge("leaf_play_held_text_bytes"), () => watch.play?.counts().textBytes ?? 0],
      [Metric.gauge("leaf_play_lanes"), () => watch.play?.counts().lanes ?? 0],
    ]);
    return watch;
  }),
);

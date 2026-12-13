import { memoryUsage } from "bun:jsc";
import { Buffer } from "node:buffer";

import { Reader } from "@sequoia-leaf/factory/bytes.ts";
import { TICK_MS } from "@sequoia-leaf/factory/clock.ts";
import { Clock, Context, Effect, Layer, Metric } from "effect";

import { readOnAsk } from "./metrics.ts";
import type { Copies } from "./play/copies.ts";
import type { Copy, Lane } from "./play/lanes.ts";
import { landWorkers } from "./workers/land.ts";

const MiB = 1024 * 1024;
const COLLECT_AT = 768 * MiB;
const REARM_BELOW = 512 * MiB;
const MAX_JOBS = 32;

function fullCollection() {
  const start = performance.now();
  Bun.gc(true);
  const pauseMs = performance.now() - start;
  const { rss, heapUsed, external } = process.memoryUsage();
  return { pauseMs, after: { rss, heapUsed, external, committed: memoryUsage().currentCommit } };
}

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
  #collected = false;
  #last: number;
  // On Linux this is mimalloc's commit across the process. It can include
  // backing stores absent from the serving isolate's external count.
  #committed = memoryUsage().currentCommit;
  play?: ReturnType<typeof retained>;
  rooms?: () => number;

  constructor(initial: number) {
    this.#last = initial;
  }

  answered(route: string, bytes: number | null) {
    if (this.#routes.length === 20) this.#routes.shift();
    this.#routes.push({ route, bytes });
  }

  sample(rss: number) {
    const { currentCommit: committed, peakCommit } = memoryUsage();
    const commitGrowth = committed - this.#committed;
    this.#committed = committed;
    const growth = rss - this.#last;
    this.#last = rss;
    // Rearm only on a later timer sample. A brief dip during collection cannot trigger a loop.
    if (rss < REARM_BELOW) this.#collected = false;
    // A series of smaller jumps can still reach the limit without crossing 150 MiB in one read.
    this.#rising = growth > 0 && (this.#rising || this.#collected || growth > 150 * MiB || rss >= COLLECT_AT);
    if (!this.#rising) return;
    const { heapUsed, external, arrayBuffers } = process.memoryUsage();
    const jobs = this.play?.jobs() ?? [];
    const counts = this.play?.counts();
    return {
      rss,
      growth,
      committed,
      commitGrowth,
      peakCommit,
      heapUsed,
      external,
      arrayBuffers,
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

  check(rss: number, collect = fullCollection) {
    const report = this.sample(rss);
    if (!report) return Effect.void;
    const surge = Effect.logWarning("memory_surge").pipe(Effect.annotateLogs(report));
    if (rss < COLLECT_AT || this.#collected) return surge;
    return Effect.andThen(surge, () => {
      this.#collected = true;
      const before = { rss, heapUsed: report.heapUsed, external: report.external, committed: report.committed };
      const { after, pauseMs } = collect();
      this.#last = after.rss;
      this.#committed = after.committed;
      return Effect.logWarning("memory_collected").pipe(Effect.annotateLogs({ before, after, pauseMs }));
    });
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
    yield* Effect.forkScoped(Effect.forever(Effect.andThen(Effect.sleep("5 seconds"), check)));
    yield* readOnAsk([
      [Metric.gauge("leaf_play_held_copies"), () => watch.play?.counts().copies ?? 0],
      [Metric.gauge("leaf_play_held_text_bytes"), () => watch.play?.counts().textBytes ?? 0],
      [Metric.gauge("leaf_play_lanes"), () => watch.play?.counts().lanes ?? 0],
    ]);
    return watch;
  }),
);

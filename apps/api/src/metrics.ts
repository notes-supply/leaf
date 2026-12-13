import { monitorEventLoopDelay } from "node:perf_hooks";

import { BunHttpServer } from "@effect/platform-bun";
import { Clock, Duration, Effect, FileSystem, Layer, Metric, Option } from "effect";
import { HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";
import { PrometheusMetrics } from "effect/observability";

import { AppConfig } from "./config.ts";
import { GAMES } from "./play/games.ts";
import { PlayStore } from "./play/store.ts";

const SECONDS = [0.001, 0.0025, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];

export function seriesOf<I, S>(
  metric: Metric.Metric<I, S>,
): (labels: Readonly<Record<string, string>>) => Metric.Metric<I, S> {
  const made = new Map<string, Metric.Metric<I, S>>();
  return (labels) => {
    const key = Object.values(labels).join("\u0000");
    let one = made.get(key);
    if (one === undefined) {
      one = Metric.withAttributes(metric, labels);
      made.set(key, one);
    }
    return one;
  };
}

export const httpRequests = seriesOf(
  Metric.counter("http_requests_total", { description: "HTTP requests answered", incremental: true }),
);
export const httpDuration = seriesOf(
  Metric.histogram("http_request_duration_seconds", {
    description: "Time from a request to its answer's head",
    boundaries: SECONDS,
  }),
);

const jobRuns = seriesOf(
  Metric.counter("background_job_runs_total", { description: "Runs of a scheduled job", incremental: true }),
);
const jobFailures = seriesOf(
  Metric.counter("background_job_failures_total", {
    description: "Runs of a scheduled job that failed",
    incremental: true,
  }),
);
const jobLastSuccess = seriesOf(
  Metric.gauge("background_job_last_success_timestamp_seconds", {
    description: "When a scheduled job last succeeded, in Unix seconds; 0 until it has",
  }),
);

export type JobRun = "done" | "idle";

export const jobRun = (name: string, run: JobRun | "failed") =>
  Effect.gen(function* () {
    if (run === "idle") return;
    const labels = { name };
    yield* Metric.update(jobRuns(labels), 1);
    if (run === "failed") {
      yield* Metric.update(jobFailures(labels), 1);
      yield* Metric.value(jobLastSuccess(labels));
      return;
    }
    yield* Metric.update(jobLastSuccess(labels), (yield* Clock.currentTimeMillis) / 1000);
  });

export const jobSucceededAt = (name: string, at: number) => Metric.update(jobLastSuccess({ name }), at / 1000);

export type CommandOutcome = "taken" | "refused" | "failed" | "slow" | "invalid";
export const playCommands = seriesOf(
  Metric.counter("leaf_play_commands_total", { description: "Play commands, by game and outcome", incremental: true }),
);
export const playOutcome = (game: string, what: CommandOutcome, n: number) =>
  n === 0 ? Effect.void : Metric.update(playCommands({ game, outcome: what }), n);

// A process sample can include other work or a collection during the batch. Keep no player labels.
const worksBuffers = Metric.histogram("leaf_works_batch_buffer_growth_bytes", {
  description: "Positive change in serving ArrayBuffer bytes over a nonempty Works batch, including its save",
  boundaries: [0, 16384, 65536, 262144, 1048576, 2097152, 4194304],
});
export const worksBufferGrowth = (before: number) =>
  Metric.update(worksBuffers, Math.max(0, process.memoryUsage().arrayBuffers - before));

export type JobPhase = "queue" | "simulation" | "codec" | "sqlite" | "other";
export const playJobSeconds = seriesOf(
  Metric.histogram("leaf_play_job_seconds", {
    description: "Time a play job spent in each phase",
    boundaries: [0.0001, 0.00025, 0.0005, ...SECONDS],
  }),
);

export const playSliceSeconds = seriesOf(
  Metric.histogram("leaf_play_slice_seconds", {
    description: "Time each slice of a catch-up on the workers spent waiting its turn, and running",
    boundaries: [0.0001, 0.00025, 0.0005, ...SECONDS],
  }),
);

const playOverdue = seriesOf(
  Metric.gauge("leaf_play_overdue_seconds", {
    description: "How long the state due a tend longest has been due, by game; 0 when none is",
  }),
);

export const pageErrors = seriesOf(
  Metric.counter("leaf_page_errors_total", { description: "Failures pages reported", incremental: true }),
);
export const pageErrorsDropped = seriesOf(
  Metric.counter("leaf_page_errors_dropped_total", {
    description: "Page reports dropped past a limit",
    incremental: true,
  }),
);

export const pageSlowFrames = seriesOf(
  Metric.counter("leaf_page_slow_frames_total", {
    description: "Frame gaps above the bucket in ms",
    incremental: true,
  }),
);
export const pageWatchedSeconds = seriesOf(
  Metric.counter("leaf_page_watched_seconds_total", {
    description: "Seconds of full-rate drawing watched",
    incremental: true,
  }),
);
export const pageFrames = seriesOf(
  Metric.counter("leaf_page_frames_total", { description: "Full-rate frames watched", incremental: true }),
);
export const pageFramesDropped = seriesOf(
  Metric.counter("leaf_page_frames_dropped_total", {
    description: "Frame reports dropped past a limit",
    incremental: true,
  }),
);
export const pageFrameDetailsDropped = Metric.counter("leaf_page_frame_details_dropped_total", {
  description: "Frame reports kept without their invalid Works detail",
  incremental: true,
});

/**
 * The world's routes, for opening day (`routes/world.ts`): each claim of a home by its result (`held` a first home,
 * `moved`, `again` the site already held, or the refusal's code), each giving up, and each ride sent (`kept`, `ended`, or
 * the refusal's code). Labels are those words alone, never whose.
 */
export const worldClaims = seriesOf(
  Metric.counter("leaf_world_claims_total", {
    description: "Claims of a home on the world, by result",
    incremental: true,
  }),
);
export const worldGiveUps = seriesOf(
  Metric.counter("leaf_world_give_ups_total", {
    description: "Homes given up on the world, by result",
    incremental: true,
  }),
);
export const worldOutpostTakes = seriesOf(
  Metric.counter("leaf_world_outpost_takes_total", {
    description: "Takes of an outpost on the world, by result",
    incremental: true,
  }),
);
export const worldRides = seriesOf(
  Metric.counter("leaf_world_rides_total", { description: "Rides sent on the world, by result", incremental: true }),
);
/** Pages told no free home fits their member's yard (`routes/reports.ts`). */
export const worldNowhere = seriesOf(
  Metric.counter("leaf_world_nowhere_total", {
    description: "Pages that found no free home fitting their member's yard",
    incremental: true,
  }),
);
/** Works yards of before the world laid again round what they built, by result: `relaid`, or why not (`world/relay.ts`). */
export const worksRelaid = seriesOf(
  Metric.counter("leaf_works_relaid_total", {
    description: "Works yards of before the world laid again round what they built, by result",
    incremental: true,
  }),
);
/** What a re-lay the sweep held would have lost, by kind: one for each kind, each time a yard is held (`world/relay.ts`). */
export const worksRelayHeld = seriesOf(
  Metric.counter("leaf_works_relay_held_total", {
    description: "Works yards the sweep did not lay again because it would have lost progress, by what",
    incremental: true,
  }),
);
/** Works yards of before the world left: not looked at yet this run of Leaf, or refused (`world/relay.ts`). */
export const worksOldYards = Metric.gauge("leaf_works_old_yards", {
  description: "Works yards of before the world not yet laid again",
});
/** Homes held on the world, counted again at each claim and giving up (`world/claims.ts`). */
export const worldHomes = Metric.gauge("leaf_world_homes", { description: "Homes held on the world" });
/** The world's regions, the first among them, counted as Leaf starts and as each grows (`world/regions.ts`). */
export const worldRegions = Metric.gauge("leaf_world_regions", {
  description: "Regions of the world, the first among them",
});
/**
 * Each region grown (`world/growth.ts`): how long its making took, and the share of a core its worker kept to while
 * making it (busy over all), which the worker holds under a half.
 */
export const worldGrowth = {
  seconds: Metric.histogram("leaf_world_growth_seconds", {
    description: "How long each region of the world took to grow, off the thread that serves",
    boundaries: Metric.exponentialBoundaries({ start: 2, factor: 1.5, count: 10 }),
  }),
  core: Metric.gauge("leaf_world_growth_core", {
    description: "The share of a core the last region's worker kept to while growing it",
  }),
  failed: Metric.counter("leaf_world_growth_failed_total", {
    description: "Regions the world could not grow (Leaf tries again later)",
    incremental: true,
  }),
};

export const liveRefused = seriesOf(
  Metric.counter("leaf_live_refused_total", { description: "Live openings refused, by reason", incremental: true }),
);
export const live = {
  players: Metric.gauge("leaf_live_players", { description: "Players in Live, connected or in their grace" }),
  connections: Metric.gauge("leaf_live_connections", { description: "Open live connections" }),
  rooms: Metric.gauge("leaf_live_rooms", { description: "Rooms with anybody in them" }),
  opened: Metric.counter("leaf_live_opened_total", { description: "Live connections opened" }),
  closed: seriesOf(
    Metric.counter("leaf_live_closed_total", {
      description: "Live connections closed: by the page, dropped, or by Leaf",
    }),
  ),
  framesDropped: Metric.counter("leaf_live_frames_dropped_total", {
    description: "Frames from pages that could not be read or were over an allowance",
  }),
  handoffs: Metric.counter("leaf_live_handoffs_total", {
    description: "Openings that handed a player over from one of their pages to another",
  }),
  ticks: Metric.counter("leaf_live_ticks_total", { description: "Live's ticks, at which rooms send what moved" }),
  roomsFlushed: Metric.counter("leaf_live_rooms_flushed_total", {
    description: "Rooms that sent a snapshot at a tick; over ticks, rooms flushed a tick",
  }),
  framesSent: seriesOf(
    Metric.counter("leaf_live_frames_sent_total", {
      description: "Frames given to players' connections: rooms' snapshots (motion), and who is about (about)",
    }),
  ),
  bytesSent: seriesOf(
    Metric.counter("leaf_live_bytes_sent_total", {
      description: "Bytes of the frames given to players' connections, by kind as frames_sent; a text's in characters",
    }),
  ),
};

const databaseBytes = seriesOf(Metric.gauge("leaf_database_bytes", { description: "Size of the database's files" }));

const loop = {
  p50: Metric.gauge("leaf_event_loop_delay_p50_seconds", { description: "Median event-loop delay over the last 15 s" }),
  p99: Metric.gauge("leaf_event_loop_delay_p99_seconds", {
    description: "99th percentile event-loop delay over the last 15 s",
  }),
  max: Metric.gauge("leaf_event_loop_delay_max_seconds", {
    description: "Longest event-loop delay over the last 15 s",
  }),
};

const process$ = {
  cpu: Metric.counter("process_cpu_seconds_total", { description: "CPU time used, user and system" }),
  resident: Metric.gauge("process_resident_memory_bytes", { description: "Resident memory" }),
  virtual: Metric.gauge("process_virtual_memory_bytes", { description: "Virtual memory" }),
  openFds: Metric.gauge("process_open_fds", { description: "Open file descriptors" }),
  maxFds: Metric.gauge("process_max_fds", { description: "Most file descriptors the process may open" }),
  threads: Metric.gauge("process_threads", { description: "Threads" }),
  started: Metric.gauge("process_start_time_seconds", { description: "When the process started, in Unix seconds" }),
};

const NO_UPDATE = { update: () => {}, modify: () => {} };

export const readOnAsk = (
  gauges: ReadonlyArray<readonly [Metric.Gauge<number>, () => number]>,
  counters: ReadonlyArray<readonly [Metric.Counter<number>, () => number]> = [],
) =>
  Effect.gen(function* () {
    const context = yield* Effect.context();
    const registered = [
      ...gauges.map(([m, read]) => Metric.registerUnsafe(m, context, { get: () => ({ value: read() }), ...NO_UPDATE })),
      ...counters.map(([m, read]) =>
        Metric.registerUnsafe(m, context, { get: () => ({ count: read() }), ...NO_UPDATE }),
      ),
    ];
    yield* Effect.addFinalizer(() => Effect.sync(() => registered.forEach((r) => r.remove())));
  });

const seconds = (ns: number) => (Number.isFinite(ns) ? ns / 1e9 : 0);

const LOOP_WINDOW = Duration.seconds(15);

// Kubernetes limits the whole cgroup, including the picture renderer. RSS only covers Bun.
// Outside a v2 container a file may be absent and an unlimited maximum reads "max".
const container = {
  current: Metric.gauge("leaf_container_memory_current_bytes", { description: "Memory charged to Leaf's cgroup" }),
  peak: Metric.gauge("leaf_container_memory_peak_bytes", { description: "Peak charge since this container started" }),
  limit: Metric.gauge("leaf_container_memory_limit_bytes", { description: "Finite cgroup memory limit" }),
};

export const containerSample = (root: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const read = (file: string) =>
      fs.readFileString(`${root}/memory.${file}`).pipe(
        Effect.map((s) => (/^\d+$/.test(s.trim()) ? Number(s) : undefined)),
        Effect.orElseSucceed(() => undefined),
      );
    const [current, peak, limit] = yield* Effect.all([read("current"), read("peak"), read("max")]);
    if (current === undefined) return;
    yield* Metric.update(container.current, current);
    if (peak !== undefined) yield* Metric.update(container.peak, peak);
    if (limit !== undefined) yield* Metric.update(container.limit, limit);
    return { current, peak, limit };
  });

export const RuntimeMetrics = Layer.effectDiscard(
  Effect.gen(function* () {
    const delay = monitorEventLoopDelay({ resolution: 10 });
    delay.enable();
    yield* Effect.addFinalizer(() => Effect.sync(() => delay.disable()));
    const sample = containerSample("/sys/fs/cgroup");
    let windows = 0;
    const read = Effect.gen(function* () {
      yield* Metric.update(loop.p50, seconds(delay.percentile(50)));
      yield* Metric.update(loop.p99, seconds(delay.percentile(99)));
      yield* Metric.update(loop.max, seconds(delay.max));
      delay.reset();
    });
    // Keep the 1, 5 and 10 minute readings together with surge logs, even if a rollout
    // replaces the pod. No requests, jobs or environment enter these samples.
    const charge = Effect.gen(function* () {
      const reading = yield* sample;
      if (reading && windows++ % 4 === 0)
        yield* Effect.logInfo("memory_sample").pipe(
          Effect.annotateLogs({ ...reading, rss: process.memoryUsage.rss(), uptime: Math.floor(process.uptime()) }),
        );
    });
    yield* Effect.forkScoped(Effect.forever(Effect.andThen(charge, Effect.andThen(Effect.sleep(LOOP_WINDOW), read))));
    const started = Date.now() / 1000 - process.uptime();
    yield* readOnAsk(
      [
        [process$.resident, () => process.memoryUsage.rss()],
        [process$.started, () => started],
      ],
      [
        [
          process$.cpu,
          () => {
            const used = process.cpuUsage();
            return (used.user + used.system) / 1e6;
          },
        ],
      ],
    );
  }),
);

const fromProc = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const stat = (yield* fs.readFileString("/proc/self/stat")).split(") ")[1]?.split(" ") ?? [];
  yield* Metric.update(process$.threads, Number(stat[17]));
  yield* Metric.update(process$.virtual, Number(stat[20]));
  yield* Metric.update(process$.openFds, (yield* fs.readDirectory("/proc/self/fd")).length);
  const limit = /^Max open files\s+(\d+)/m.exec(yield* fs.readFileString("/proc/self/limits"))?.[1];
  if (limit !== undefined) yield* Metric.update(process$.maxFds, Number(limit));
}).pipe(Effect.ignore);

const sizeOf = (path: string) =>
  FileSystem.FileSystem.use((fs) => fs.stat(path)).pipe(
    Effect.map((info) => Number(info.size)),
    Effect.option,
  );

export const metricsText = Effect.gen(function* () {
  const now = yield* Clock.currentTimeMillis;
  const firstDue = yield* PlayStore.use((store) => store.firstDue);
  for (const played of Object.values(GAMES)) {
    if (!played.tends) continue;
    const due = firstDue.get(played.id);
    yield* Metric.update(playOverdue({ game: played.id }), due === undefined ? 0 : Math.max(0, now - due) / 1000);
  }
  const { databasePath } = yield* AppConfig;
  if (databasePath !== ":memory:") {
    for (const [file, path] of [
      ["database", databasePath],
      ["wal", `${databasePath}-wal`],
    ] as const) {
      yield* Metric.update(
        databaseBytes({ file }),
        Option.getOrElse(yield* sizeOf(path), () => 0),
      );
    }
  }
  yield* fromProc;
  return yield* PrometheusMetrics.format();
});

export const MetricsListener = Layer.unwrap(
  Effect.gen(function* () {
    const { metrics } = yield* AppConfig;
    const answer = Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      if (request.method !== "GET" || request.url !== "/metrics") return HttpServerResponse.empty({ status: 404 });
      return HttpServerResponse.text(yield* metricsText, { contentType: "text/plain; version=0.0.4; charset=utf-8" });
    });
    return HttpServer.serve(answer).pipe(
      Layer.provide(BunHttpServer.layer({ hostname: metrics.hostname, port: metrics.port })),
    );
  }),
);

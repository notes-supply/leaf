// One size and watched count per slot, e.g. timeout -k 2 173 bun apps/api/test/load/watched.ts 10 5
// Try 10 4, 10 5, 3 14 and 1 43. Only testLeaf's SQLite in memory. All owners share one sited land.
// Append "cold" for paired background sweeps, e.g. bun apps/api/test/load/watched.ts 10 4 cold
import { loadavg } from "node:os";

import { clockOf, FACTORY, here, LEAD, stepTo, TICK_MS } from "@sequoia-leaf/factory";
import { running } from "@sequoia-leaf/factory/test/running.ts";
import { Array as Arr, Effect, Metric } from "effect";

import { playJobSeconds } from "../../src/metrics.ts";
import type { Catchups } from "../../src/play/catchup.ts";
import { GAMES } from "../../src/play/games.ts";
import { type JobTimes, Play, type Playing } from "../../src/play/service.ts";
import { KeptLive, TEND_AFTER } from "../../src/play/tending.ts";
import { noNetwork, testLeaf } from "../support.ts";
import { slicesWatched, warmCatchups } from "../warm-workers.ts";
import { ownerId, spread } from "./shared.ts";

const scale = Number(process.argv[2]);
const count = Number(process.argv[3]);
const cold = process.argv[4] === "cold";
const keptLive = KeptLive.defaultValue();
if (
  !keptLive ||
  ![1, 3, 10].includes(scale) ||
  !Number.isInteger(count) ||
  count < 1 ||
  count > keptLive.most ||
  process.argv.length !== (cold ? 5 : 4)
)
  throw new Error("Usage: bun apps/api/test/load/watched.ts <1|3|10> <yards, 1..64> [cold]");

const every = keptLive.everyMs;
const owners = Arr.makeBy(count, (i) => ({ playerId: ownerId(i), guest: false }));
const { yard, facts, body } = await running(4836 * scale);
const works = GAMES.works;
const id = yard.land.id;
let now = Date.UTC(2026, 11, 12, 12);
// All start one keep interval past due. A normal save is LEAD ticks behind the page.
const age = TEND_AFTER + every;
const saved = now - age;
yard.at = saved - LEAD * TICK_MS;
yard.seen = here(yard);
const state = FACTORY.encode(yard);
if (!id || works.needs(state)[0] !== id) throw new Error("Expected a sited yard");

async function seed(leaf: ReturnType<typeof testLeaf>) {
  await leaf.query((sql) => sql`INSERT INTO works_lands (id, body, made_at) VALUES (${id}, ${body}, ${saved})`);
  const states = Arr.map(owners, ({ playerId }) => ({
    playerId,
    game: works.id,
    rev: 1,
    state,
    updatedAt: saved,
    dueAt: saved + TEND_AFTER,
    placed: 1,
  }));
  await leaf.query((sql) => sql`INSERT INTO play_state ${sql.insert(states)}`);
}

// Probe the serving thread independently of job duration. Count every 1 ms deadline a stall
// covers, even when the timer couldn't run, including the last interval before the sweep ends.
async function background(workers: Catchups | null, expected: string) {
  let slices = 0;
  let finished = 0;
  // UTF-8 bytes of the changing payloads in both directions, excluding RPC framing and metadata.
  let land = 0;
  let sent = 0;
  let received = 0;
  const leaf = testLeaf(
    { now },
    noNetwork,
    { playWorkers: 0 },
    {
      catchup: () =>
        workers &&
        slicesWatched(workers, (ask, slice) => {
          if (!ask.land) throw new Error("Missing land");
          slices++;
          land += Buffer.byteLength(ask.land.id) + Buffer.byteLength(ask.land.body);
          sent += Buffer.byteLength(ask.text) + Buffer.byteLength(ask.postcard ?? "");
          return Effect.tap(slice, (reply) =>
            Effect.sync(() => {
              if (reply.status !== "kept") throw new Error("Slice not kept");
              if (!reply.further) finished++;
              received += Buffer.byteLength(reply.text) + Buffer.byteLength(reply.postcard ?? "");
            }),
          );
        }),
    },
  );
  try {
    await seed(leaf);
    const play = await leaf.run(Play);
    const waits: number[] = [];
    const start = performance.now();
    let next = start + 1;
    const probe = () => {
      const t = performance.now();
      while (next <= t) waits.push(t - next++);
    };
    const timer = setInterval(probe, 1);
    try {
      await leaf.run(Effect.flatten(play.tend([works])));
    } finally {
      clearInterval(timer);
      probe();
    }
    const wall = performance.now() - start;
    const [row] = await leaf.query<{ n: number; writes: number }>(
      (sql) => sql`
      SELECT count(*) AS n, sum(rev - 1) AS writes FROM play_state
      WHERE state = ${expected} AND due_at = ${now + TEND_AFTER}`,
    );
    if (row?.n !== count || row.writes !== (workers ? slices : count) || (workers && finished !== count))
      throw new Error("Sweep did not keep every yard as expected");
    return {
      workers: workers ? 1 : 0,
      wall_ms: Math.round(wall),
      serving_ms: spread(waits),
      slices,
      bytes: { land, sent, received, total: land + sent + received },
    };
  } finally {
    await leaf.dispose();
  }
}

if (cold) {
  stepTo(yard, clockOf(yard, now) - LEAD);
  const expected = FACTORY.encode(yard);
  const pool = await warmCatchups();
  const load = [loadavg()[0]];
  const watch = setInterval(() => load.push(loadavg()[0]), 1000);
  try {
    // Fresh Play and SQLite per sweep. Warm each path once, then alternate which goes first.
    const runs = [];
    for (let pair = 0; pair <= 4; pair++) {
      for (const workers of pair % 2 ? [pool.catchups, null] : [null, pool.catchups]) {
        // oxlint-disable-next-line no-await-in-loop -- never measure overlapping sweeps
        const result = await background(workers, expected);
        if (pair > 0) runs.push(result);
      }
    }
    console.log(JSON.stringify({ scale, count, pieces: facts.pieces, age, load: [...load, loadavg()[0]], runs }));
  } finally {
    clearInterval(watch);
    await pool.close();
  }
  process.exit(0);
}

// Hold game time fixed while the owners open, then let it run for real through the keep sweeps.
// The serving thread's monotonic clock, sleep, slice and keep budgets are real throughout.
let since: number | null = null;
const clock = {
  get now() {
    return since === null ? now : now + Math.floor(performance.now() - since);
  },
};
type Timed = JobTimes & { end: number };
const jobs: Timed[] = [];
const playWorkers = 1;
let writes = 0;
let slices = 0;
const leaf = testLeaf(
  clock,
  noNetwork,
  { playWorkers },
  {
    keptLive,
    meter: (job) => void jobs.push({ ...job, end: performance.now() }),
    play: (store) => ({
      ...store,
      write: (...args) => Effect.tap(store.write(...args), () => Effect.sync(() => void writes++)),
    }),
    // Keep GAMES.works itself. A substitute fails the worker identity check in onWorkers.
    catchup: (workers) => {
      if (!workers) throw new Error("Expected catch-up workers");
      return slicesWatched(workers, (_, slice) => {
        slices++;
        return slice;
      });
    },
  },
);

const ms = (n: number) => Number(n.toFixed(3));
const total = (j: JobTimes) => j.waited + j.worked + j.sqlite;

// The loop sleeps a full second between sweeps. Measure from first job arrival to last job
// completion, dropping both edges of the observation window. A final job may cross the budget.
function sweeps(keeps: Timed[]) {
  const groups: { start: number; end: number; reached: number; behind: number }[] = [];
  for (const job of keeps) {
    const start = job.end - total(job);
    const prev = groups.at(-1);
    if (!prev || start - prev.end > every / 2) groups.push({ start, end: job.end, reached: 1, behind: job.behind });
    else {
      prev.end = job.end;
      prev.reached++;
      prev.behind = Math.max(prev.behind, job.behind);
    }
  }
  const whole = groups.slice(1, -1);
  if (!whole.length || whole.some((s) => s.reached > count)) throw new Error("No reliable keep sweeps");
  return {
    elapsed_ms: spread(whole.map((s) => s.end - s.start)),
    start_gap_ms: spread(whole.map((s, i) => s.start - (groups[i]?.start ?? s.start))),
    incomplete_sweeps: whole.filter((s) => s.reached < count).length,
    sweep_ms: whole.map((s) => ms(s.end - s.start)),
    skipped_yards: whole.map((s) => count - s.reached),
    oldest_job_ms: whole.map((s) => s.behind),
  };
}

// worked includes simulation and codec. sqlite counts only spans marked inSqlite by Play.
// The codec includes decode on a cold open, just game.text() for a held tend or batch.
async function measure(kind: JobTimes["kind"], run: () => Promise<unknown>) {
  const codec = Metric.value(playJobSeconds({ game: works.id, kind, phase: "codec" }));
  const before = await leaf.run(codec);
  const from = jobs.length;
  const written = writes;
  const workers = slices;
  const start = performance.now();
  await run();
  const elapsed = performance.now() - start;
  // Jobs signal the caller before their finalizer records the phase histogram.
  await Bun.sleep(0);
  const after = await leaf.run(codec);
  const rows = jobs.slice(from).filter((j) => j.kind === kind);
  if (!rows.length || after.count - before.count !== rows.length || (kind !== "keep" && rows.length !== count))
    throw new Error(`Incomplete ${kind} jobs`);
  return {
    wall_ms: ms(elapsed),
    state_writes: writes - written,
    worker_slices: slices - workers,
    codec_mean_ms: ms((1000 * (after.sum - before.sum)) / rows.length),
    job_ms: spread(rows.map(total)),
    waited_ms: spread(rows.map((j) => j.waited)),
    worked_ms: spread(rows.map((j) => j.worked)),
    simulation_ms: spread(rows.map((j) => j.simulated)),
    sqlite_ms: spread(rows.map((j) => j.sqlite)),
    behind_ms: spread(rows.map((j) => j.behind)),
    ...(kind === "keep" ? sweeps(rows) : {}),
  };
}

const load = [loadavg()[0] ?? 0];
const watch = setInterval(() => load.push(loadavg()[0] ?? 0), 1000);
try {
  await seed(leaf);
  const play = await leaf.run(Play);
  const each = (visit: (p: Playing) => Effect.Effect<void>) =>
    leaf.run(Effect.forEach(owners, visit, { discard: true }));
  const open = await measure("open", () =>
    each((p) =>
      Effect.map(play.open(p, works), (o) => {
        if (o.status !== "open" || o.on !== "1") throw new Error("Sited open failed");
      }),
    ),
  );
  const keep = await measure("keep", async () => {
    since = performance.now();
    await Bun.sleep(age);
    now = clock.now;
    since = null;
  });
  // Freeze at the end of the observation. Tend saves the kept copies. At that same time,
  // an empty flush encodes an unchanged state and a page collect advances through LEAD.
  const tend = await measure("tend", () => leaf.run(Effect.flatten(play.tend([works]))));
  const tick = clockOf(yard, now);
  const send = (commands: readonly object[]) =>
    measure("batch", () =>
      each((p) =>
        Effect.map(play.send(p, works, commands, "1"), (b) => {
          if (b.status !== "done" || b.results.length !== commands.length || b.results.some((r) => "refused" in r))
            throw new Error("Batch failed");
        }),
      ),
    );
  const empty = await send([]);
  const collect = await send([{ do: "collect", tick, id: "collect" }]);
  console.log(
    JSON.stringify(
      {
        scale,
        count,
        pieces: facts.pieces,
        keptLive,
        playWorkers,
        load: [...load, loadavg()[0]],
        cold_age_ms: age,
        open,
        keep,
        tend,
        empty,
        collect,
      },
      null,
      2,
    ),
  );
} finally {
  clearInterval(watch);
  await leaf.dispose();
}

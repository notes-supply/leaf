// bun apps/api/test/load/post-play.ts <fixture> [sweeps] [watched seconds]
// Add --seed <new sqlite file> instead to replay the routed owner alone with worker-tend-dry-run.ts.
import { existsSync } from "node:fs";
import { loadavg } from "node:os";

import { Array as Arr, Effect, Schema } from "effect";

import { GAMES } from "../../src/play/games.ts";
import { type JobTimes, Play } from "../../src/play/service.ts";
import { KeptLive, TEND_AFTER } from "../../src/play/tending.ts";
import { noNetwork, readSettings, testLeaf } from "../support.ts";
import { slicesWatched } from "../warm-workers.ts";
import { HOME, SAVED, SITES } from "./post-stage.ts";
import { ownerId, spread } from "./shared.ts";

const [file, mode, option] = process.argv.slice(2);
const seed = mode === "--seed";
const sweeps = seed ? 0 : Number(mode ?? 12),
  watch = seed ? 0 : Number(option ?? 0);
if (
  !file ||
  !Number.isInteger(sweeps) ||
  sweeps < 0 ||
  !Number.isFinite(watch) ||
  watch < 0 ||
  (seed && (!option || existsSync(option)))
)
  throw Error("Expected fixture, then sweeps and seconds, or --seed and an unused path");
const Fixture = Schema.NonEmptyArray(Schema.Struct({ state: Schema.String, bodies: Schema.Array(Schema.String) }));
const start = Schema.decodeUnknownSync(Fixture)(await Bun.file(file).json());
const workers = readSettings({}).playWorkers;
const clock = { now: SAVED };
const jobs: JobTimes[] = [];
let slices = 0,
  routed = 0,
  peakLoad = 0;
const keptLive = KeptLive.defaultValue();
if (!keptLive) throw Error("missing keep settings");
const leaf = testLeaf(
  clock,
  noNetwork,
  {
    playWorkers: workers,
    worldOpen: true,
    worldGrow: false,
    worldOutposts: true,
    ...(seed && option && { databasePath: option }),
  },
  {
    keptLive,
    meter: (j) => void jobs.push(j),
    catchup: (pool) =>
      pool &&
      slicesWatched(pool, (ask, work) => {
        slices++;
        if (ask.player === ownerId(0)) routed++;
        return work;
      }),
  },
);
const measure = async (fn: () => Promise<unknown>) => {
  const began = performance.now(),
    delays: number[] = [];
  let next = began + 1;
  const pulse = () => {
    const t = performance.now();
    while (next <= t) delays.push(t - next++);
  };
  const handle = setInterval(pulse, 1);
  try {
    await fn();
  } finally {
    clearInterval(handle);
    pulse();
  }
  return { wall: Math.round(performance.now() - began), timer: spread(delays) };
};
const log = (row: object) =>
  console.log(
    JSON.stringify({
      ...row,
      workers,
      slices,
      routed,
      peakLoad,
      rss: Math.round(process.memoryUsage.rss() / 1048576),
      peak: Math.round(process.resourceUsage().maxRSS / 1024),
    }),
  );
const load = setInterval(() => (peakLoad = Math.max(peakLoad, loadavg()[0] ?? 0)), 500);
try {
  const homes = seed ? [start[0]] : start;
  const records = new Map<string, string>();
  const states = homes.map(({ state, bodies }, i) => {
    for (const body of bodies) records.set(Bun.CryptoHasher.hash("sha256", body, "hex"), body);
    return {
      playerId: ownerId(i),
      game: "works",
      rev: 1,
      state,
      updatedAt: SAVED,
      dueAt: SAVED + TEND_AFTER,
      placed: 1,
    };
  });
  const lands = Array.from(records, ([id, body]) => ({ id, body, madeAt: SAVED }));
  if (!Arr.isArrayNonEmpty(lands) || !Arr.isArrayNonEmpty(states)) throw Error("Empty stage");
  await leaf.query((sql) => sql`INSERT INTO works_lands ${sql.insert(lands)}`);
  await leaf.query((sql) => sql`INSERT INTO play_state ${sql.insert(states)}`);
  await leaf.query(
    (sql) => sql`INSERT INTO world_homes(site,player_id,moved_at) VALUES(${HOME},${ownerId(0)},${SAVED})`,
  );
  if (start[0].bodies.length > 1) {
    const rows = SITES.map((site, i) => ({ site, playerId: ownerId(0), takenAt: SAVED + i }));
    if (!Arr.isArrayNonEmpty(rows)) throw Error("No outposts");
    await leaf.query((sql) => sql`INSERT INTO world_outposts ${sql.insert(rows)}`);
  }
  if (!seed) {
    const play = await leaf.run(Play);
    const tend = () => leaf.run(Effect.flatten(play.tend([GAMES.works])));
    const sweep = async (index: number) => {
      clock.now += TEND_AFTER + 1;
      jobs.length = 0;
      const measured = await measure(tend);
      const n = jobs.filter((j) => j.kind === "tend").length;
      if (n !== states.length) throw Error("missed tend");
      log({ index, ...measured, tends: n });
    };
    Bun.gc(true);
    for (let i = 1; i <= sweeps; i++) {
      // oxlint-disable-next-line no-await-in-loop -- each sweep starts from the previous sweep's save
      await sweep(i);
    }
    const rows = await leaf.query(
      (sql) =>
        sql<{
          state: string;
          dueAt: number;
        }>`SELECT state,due_at AS dueAt FROM play_state WHERE game='works' ORDER BY player_id`,
    );
    log({
      hash: Bun.CryptoHasher.hash("sha256", JSON.stringify(rows), "hex"),
      bytes: Buffer.byteLength(rows[0]?.state ?? ""),
    });
    if (watch) {
      const ids = [0, 1, 4, 5, 6];
      for (const player of ids) {
        // oxlint-disable-next-line no-await-in-loop -- stage the five open owners before watching
        const res = await leaf.run(play.open({ playerId: ownerId(player), guest: false }, GAMES.works));
        if (res.status !== "open") throw Error(res.status);
      }
      jobs.length = 0;
      const from = performance.now(),
        at = clock.now;
      const interval = setInterval(() => (clock.now = at + Math.floor(performance.now() - from)), 10);
      try {
        const measured = await measure(() => Bun.sleep(watch * 1000));
        const keeps = jobs.filter((j) => j.kind === "keep");
        log({ watch, ...measured, keeps: keeps.length, lag: spread(keeps.map((j) => j.behind)) });
      } finally {
        clearInterval(interval);
      }
    }
  }
} finally {
  clearInterval(load);
  await leaf.dispose();
}

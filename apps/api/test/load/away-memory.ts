// bun apps/api/test/load/away-memory.ts [sweeps] [large]. One fresh testLeaf per run.
// Four watched, the other 42 due in every sweep. Freeze time during the sweep.
import { memoryUsage } from "bun:jsc";
import { loadavg } from "node:os";

import * as F from "@sequoia-leaf/factory";
import { running } from "@sequoia-leaf/factory/test/running.ts";
import { Array as Arr, Effect } from "effect";

import { GAMES } from "../../src/play/games.ts";
import { Play } from "../../src/play/service.ts";
import { KeptLive, TEND_AFTER } from "../../src/play/tending.ts";
import { noNetwork, readSettings, testLeaf } from "../support.ts";
import { slicesWatched } from "../warm-workers.ts";
import { ownerId, spread } from "./shared.ts";

const sweeps = Number(process.argv[2] ?? 12);
const large = Number(process.argv[3] ?? 2);
if (!Number.isInteger(sweeps) || sweeps < 1 || !Number.isInteger(large) || large < 1 || large > 46)
  throw new Error("Expected positive sweeps, 1..46 large yards");
const clock = { now: Date.UTC(2026, 11, 12, 12) };
const playWorkers = readSettings({}).playWorkers;
const keptLive = KeptLive.defaultValue();
if (!keptLive) throw new Error("Missing keep settings");
let slices = 0;
const leaf = testLeaf(
  clock,
  noNetwork,
  { playWorkers },
  {
    keptLive,
    catchup: (workers) =>
      workers &&
      slicesWatched(workers, (_, slice) => {
        slices++;
        return slice;
      }),
  },
);
const works = GAMES.works;

// Each home has 68 plots on 69,696 tiles. Leave the top left 120 × 72
// to the running lines and vary the ground beyond them for distinct land records.
function homeOf(source: F.Yard, i: number) {
  const { w, h, depot, water, deposit } = source.land;
  const side = 264;
  const pad = (from: Uint8Array, fill = 0) => {
    const out = new Uint8Array(side * side).fill(fill);
    for (let y = 0; y < h; y++) out.set(from.subarray(y * w, (y + 1) * w), y * side);
    return out;
  };
  const plot = new Uint8Array(side * side);
  const deposits = pad(deposit, F.NONE);
  const stone = F.item("stone");
  for (let t = 0; t < plot.length; t++) {
    const x = t % side;
    const y = Math.floor(t / side);
    const col = x < 120 ? 0 : 1 + Math.floor((x - 120) / 48);
    const row = y < 72 ? 0 : 1 + Math.floor((y - 72) / 12);
    plot[t] = row * 4 + col;
    if (plot[t] && (t + i * 31) % 17 === 0) deposits[t] = stone;
  }
  deposits[deposits.length - 1 - i] = F.item("sand");
  const body = F.landText({
    w: side,
    h: side,
    plots: Arr.makeBy(68, (k) => ({
      id: k === 0 ? F.YARD_PLOT : `plot-${k}`,
      name: `Plot ${k}`,
      why: "",
      price: 0,
      ring: 0,
      step: 0,
    })),
    depot,
    deposit: deposits,
    water: pad(water),
    trunk: new Uint8Array(side * side),
    plot,
  });
  const land = F.landFromRecord(body, Bun.CryptoHasher.hash("sha256", body, "hex"));
  if (!land) throw new Error("Unreadable test land");
  const placed = F.placeOn(source, land);
  if ("refused" in placed || placed.returned?.length) throw new Error("Yard changed in placement");
  if (i >= 46 - large) placed.yard.plots.push(...land.plots.slice(1).map((p) => p.plot));
  return { yard: placed.yard, body };
}

async function seed() {
  const big = await running(4836);
  const small = await running(195);
  const records = new Map<string, string>();
  const states = Arr.makeBy(46, (i) => {
    const { yard, body } = homeOf(i >= 46 - large ? big.yard : small.yard, i);
    yard.at = clock.now - F.LEAD * F.TICK_MS;
    yard.seen = F.here(yard);
    const id = yard.land.id;
    if (!id) throw new Error("No land");
    records.set(id, body);
    return {
      playerId: ownerId(i),
      game: works.id,
      rev: 1,
      state: F.encode(yard),
      updatedAt: clock.now,
      dueAt: clock.now + TEND_AFTER,
      placed: 1,
    };
  });
  const lands = Array.from(records, ([id, body]) => ({ id, body, madeAt: clock.now }));
  if (!Arr.isArrayNonEmpty(lands) || records.size !== 46) throw new Error("Missing lands");
  await leaf.query((sql) => sql`INSERT INTO works_lands ${sql.insert(lands)}`);
  await leaf.query((sql) => sql`INSERT INTO play_state ${sql.insert(states)}`);
  console.log(
    JSON.stringify({
      landBytes: lands.reduce((n, l) => n + l.body.length, 0),
      saveBytes: states.reduce((n, s) => n + s.state.length, 0),
    }),
  );
}

const mib = (n: number) => Math.round(n / 1048576);
function sample(sweep: number) {
  const { rss, heapUsed, external } = process.memoryUsage();
  const { currentCommit, peakCommit } = memoryUsage();
  console.log(
    JSON.stringify({
      sweep,
      wall: Math.round(performance.now()),
      slices,
      rss: mib(rss),
      peak: Math.round(process.resourceUsage().maxRSS / 1024),
      heap: mib(heapUsed),
      external: mib(external),
      committed: mib(currentCommit),
      peakCommit: mib(peakCommit),
    }),
  );
}
try {
  await seed();
  const play = await leaf.run(Play);
  const watch = Effect.forEach(
    [0, 1, 2, 3],
    (i) =>
      Effect.map(play.open({ playerId: ownerId(i), guest: false }, works), (o) => {
        if (o.status !== "open" || o.on !== "1") throw new Error("Failed open");
      }),
    { discard: true },
  );
  await leaf.run(watch);
  Bun.gc(true);
  console.log(JSON.stringify({ sweeps, large, playWorkers }));
  sample(0);
  const delays: number[] = [];
  const start = performance.now();
  let next = start + 1;
  let peakLoad = loadavg()[0] ?? 0;
  // Count every 1 ms deadline a stall covers, even when the timer couldn't run.
  const sampleWait = () => {
    const at = performance.now();
    while (next <= at) delays.push(at - next++);
  };
  const pulse = setInterval(sampleWait, 1);
  try {
    await leaf.run(
      Effect.forEach(
        Arr.range(1, sweeps),
        (i) =>
          Effect.gen(function* () {
            clock.now += TEND_AFTER + 1;
            yield* Effect.flatten(play.tend([works]));
            yield* watch;
            yield* Effect.sleep("5 millis");
            peakLoad = Math.max(peakLoad, loadavg()[0] ?? 0);
            sample(i);
          }),
        { discard: true },
      ),
    );
  } finally {
    clearInterval(pulse);
    sampleWait();
  }
  const rows = await leaf.query(
    (sql) =>
      sql<{
        state: string;
        dueAt: number;
      }>`SELECT state,due_at AS dueAt FROM play_state WHERE game = 'works' ORDER BY player_id`,
  );
  if (rows.length !== 46 || rows.some((r) => r.dueAt !== clock.now + TEND_AFTER)) throw new Error("Incomplete tend");
  const digest = Bun.CryptoHasher.hash("sha256", JSON.stringify(rows), "hex");
  console.log(
    JSON.stringify({ digest, wallMs: Math.round(performance.now() - start), lateMs: spread(delays), peakLoad }),
  );
} finally {
  await leaf.dispose();
}

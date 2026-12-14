import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// bun apps/api/test/load/outpost-memory.ts. One outpost taken through the play service by a busy home, beside 45 other
// held yards: the process's memory sampled every 2 ms through the take, from a baseline after the home was taken.
import * as F from "@sequoia-leaf/factory";
import { readWorld } from "@sequoia-leaf/world";
import { Array as Arr, Effect } from "effect";

import { Tripwire } from "../../src/memory.ts";
import { Coins } from "../../src/play/coins.ts";
import { GAMES } from "../../src/play/games.ts";
import { Play } from "../../src/play/service.ts";
import { outposts } from "../../src/world/outposts.ts";
import { homes } from "../../src/world/take.ts";
import { noNetwork, testLeaf } from "../support.ts";
import { ownerId } from "./shared.ts";

const now = Date.UTC(2026, 11, 13, 12);
const mib = (bytes: number) => Math.round(bytes / 1048576);
const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
// The largest outpost gate's land: the most a take makes.
const gate = world.sites.filter((s) => s.kind === "outpost").toSorted((a, b) => b.w * b.h - a.w * a.h)[0]?.id ?? -1;

// A spread of belts across the old guild land, at tier 10: the largest yard's plot and piece counts (`land-memory.ts`).
function yard(pieces: number, plots: number) {
  const y = F.create({ tier: 10, seed: 42 });
  for (const p of y.land.plots.slice(0, plots)) if (!y.plots.includes(p.plot)) y.plots.push(p.plot);
  let count = 0;
  for (let k = 0; k < y.kind.length && count < pieces; k++) {
    const i = (k * 1009) % y.kind.length;
    if (y.kind[i] !== F.NONE) continue;
    if (F.setDown(y, F.BELT, i % y.land.w, Math.floor(i / y.land.w), 0, 1e9).ok) count++;
  }
  y.at = now - F.LEAD * F.TICK_MS;
  y.seen = F.here(y);
  return F.encode(y);
}

const memory = new Tripwire(process.memoryUsage.rss());
const leaf = testLeaf(
  { now },
  noNetwork,
  { worldOpen: true, worldGrow: false, worldOutposts: true, playWorkers: 1 },
  { memory },
);
try {
  const large = yard(4836, 68);
  const small = yard(195, 81);
  const states = Arr.makeBy(46, (i) => ({
    playerId: ownerId(i + 1),
    game: "works",
    rev: 1,
    state: i === 0 ? large : small,
    updatedAt: now,
  }));
  await leaf.query((sql) => sql`INSERT INTO play_state ${sql.insert(states)}`);
  const play = await leaf.run(Play);
  await leaf.run(
    Effect.forEach(
      states,
      ({ playerId }) =>
        Effect.map(play.open({ playerId, guest: false }, GAMES.works), (r) => {
          if (r.status !== "open") throw new Error(r.status);
        }),
      { discard: true },
    ),
  );
  const busy = { playerId: ownerId(1), guest: false };
  const home = await leaf.run(Effect.flatMap(homes, ({ take }) => take(busy, 188, now)));
  if (home.is !== "held") throw new Error(`home ${home.is}`);
  await leaf.run(
    Coins.use((c) => c.post(busy.playerId, { amount: 1e6, reason: "load", game: null, key: "load", free: true }, now)),
  );
  const { take } = await leaf.run(outposts);
  Bun.gc(true);
  await Bun.sleep(500);
  const baseMiB = mib(process.memoryUsage.rss());
  let peak = process.memoryUsage.rss();
  let last = performance.now();
  let longest = 0;
  const sample = () => {
    const at = performance.now();
    longest = Math.max(longest, at - last);
    last = at;
    peak = Math.max(peak, process.memoryUsage.rss());
  };
  const sampler = setInterval(sample, 2);
  const start = performance.now();
  const times = {};
  const done = await leaf.run(take(busy, gate, F.outpostPrice(0), now, (time) => Object.assign(times, time)));
  sample();
  const ms = Math.round(performance.now() - start);
  clearInterval(sampler);
  const peakMiB = mib(Math.max(peak, process.memoryUsage.rss()));
  console.log(
    JSON.stringify({
      gate,
      ...times,
      writerGapMs: Math.round(longest),
      baseMiB,
      peakMiB,
      riseMiB: peakMiB - baseMiB,
      ms,
      done,
    }),
  );
  if (done.is !== "done") throw new Error("The outpost was not taken");
} finally {
  await leaf.dispose();
}

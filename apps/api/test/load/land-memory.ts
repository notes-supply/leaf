// bun apps/api/test/load/land-memory.ts [1|4]. Run each measurement in a fresh process for maxRSS.
import * as F from "@sequoia-leaf/factory";
import { Array as Arr, Effect } from "effect";

import { Tripwire } from "../../src/memory.ts";
import { GAMES } from "../../src/play/games.ts";
import { Play } from "../../src/play/service.ts";
import { homes } from "../../src/world/take.ts";
import { noNetwork, testLeaf } from "../support.ts";
import { ownerId } from "./shared.ts";

const moves = Number(process.argv[2] ?? 4);
if (moves !== 1 && moves !== 4) throw new Error("Expected one or four moves");
const now = Date.UTC(2026, 11, 12, 12);
const mib = (bytes: number) => Math.round(bytes / 1048576);

// A spread of belts across the old guild land. The large save matches the
// plot and piece counts of the largest yard when this was measured.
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
  const text = F.encode(y);
  if (count !== pieces || F.decode(text)?.plots.length !== plots) throw new Error("Incomplete yard");
  return text;
}

const memory = new Tripwire(process.memoryUsage.rss());
const leaf = testLeaf({ now }, noNetwork, { worldOpen: true, worldGrow: false, playWorkers: 1 }, { memory });
try {
  const large = yard(4836, 68);
  const small = yard(195, 81);
  const states = Arr.makeBy(46, (i) => ({
    playerId: ownerId(i + 1),
    game: "works",
    rev: 1,
    state: i < moves ? large : small,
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
  const { take } = await leaf.run(homes);
  const retained = memory.play?.counts();
  if (retained?.copies !== states.length) throw new Error("Expected all yards held");
  Bun.gc(true);
  await Bun.sleep(200);
  const baseMiB = mib(process.memoryUsage.rss());
  const start = performance.now();
  const answers = await Promise.all(
    states.slice(0, moves).map(async ({ playerId }, i) => {
      const reply = await leaf.run(take({ playerId, guest: false }, 188 + i, now));
      const status = reply.is === "refused" ? reply.code : reply.is;
      if (status !== "held" && status !== "not_laid") throw new Error(status);
      return { status, ms: Math.round(performance.now() - start) };
    }),
  );
  const peakMiB = Math.round(process.resourceUsage().maxRSS / 1024);
  console.log(JSON.stringify({ retained, baseMiB, peakMiB, answers }));
  if (!answers.some((a) => a.status === "held")) throw new Error("No move succeeded");
} finally {
  await leaf.dispose();
}

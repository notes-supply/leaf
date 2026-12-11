/**
 * The event loop's worst delay while the sweep lays the largest staged yards again (`Relays.sweep`), each of before the
 * world on a home of the world's that holds it, the loop watched every 5 ms throughout; and how long the owner of one
 * waits who opens it while the sweep is busy with another (`Relays.opening`). Run: `bun test/relay-loop.ts` (a script,
 * about 4 GiB under a 3G cap).
 */
import { readFileSync } from "node:fs";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

import { playerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { readWorld } from "@sequoia-leaf/world";
import { Effect } from "effect";

import { Relays } from "../src/world/relay.ts";
import { fakeBackend, testLeaf } from "./support.ts";

const T0 = Date.UTC(2026, 11, 11, 12);
const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
const homes = world.sites.filter((s) => s.kind === "home" && s.yard.w >= 150 && s.yard.h >= 112);

/** The staged large yard, and the same owning every plot of the guild land (the largest box a yard of before the world has). */
function yardsOf(): { readonly name: string; readonly text: string }[] {
  const large = staged("large");
  const whole = staged("large");
  for (const p of whole.land.plots) if (!whole.plots.includes(p.plot)) whole.plots.push(p.plot);
  return [
    { name: "large", text: F.encode(Object.assign(large, { at: T0 })) },
    { name: "whole guild land", text: F.encode(Object.assign(whole, { at: T0 })) },
  ];
}

const clock = { now: T0 };
const { fetcher } = fakeBackend({});
const leaf = testLeaf(clock, fetcher, { worldOpen: true });
const staging = [...yardsOf(), ...yardsOf()];
const players = staging.map((_, k) => playerId(`20000000-0000-0000-0000-${String(k + 1).padStart(12, "0")}`));
await Promise.all(
  staging.flatMap((y, k) => [
    leaf.query(
      (sql) => sql`INSERT INTO play_state (player_id, game, rev, state, updated_at)
                   VALUES (${players[k] ?? ""}, 'works', 1, ${y.text}, ${T0})`,
    ),
    leaf.query(
      (sql) =>
        sql`INSERT INTO world_homes (site, player_id, moved_at) VALUES (${homes[k]?.id ?? -1}, ${players[k] ?? ""}, ${T0})`,
    ),
  ]),
);
// Leaf up first: its own start is not the sweep's.
await leaf.run(Relays.use(() => Effect.void));
const loop = monitorEventLoopDelay({ resolution: 5 });
loop.enable();
const began = performance.now();
// The last yard's owner opens it as the sweep starts on the first: theirs goes next.
const sweeping = leaf.run(Relays.use((r) => r.sweep));
const last = { playerId: players.at(-1) ?? players[0] ?? playerId(""), guest: false };
const opened = performance.now();
const said = await leaf.run(Relays.use((r) => r.opening(last)));
await leaf.run(Relays.use((r) => r.due(last)));
const waited = performance.now() - opened;
await sweeping;
const took = performance.now() - began;
loop.disable();
const laid = await leaf.query<{ n: number }>((sql) => sql`SELECT count(*) AS n FROM works_relaid`);
console.log(
  `${laid[0]?.n ?? 0} of ${staging.length} yards laid again, ${(took / 1000).toFixed(2)} s in all;` +
    ` event loop worst delay ${(loop.max / 1e6).toFixed(0)} ms, p99 ${(loop.percentile(99) / 1e6).toFixed(0)} ms`,
);
console.log(
  `opened during the sweep (${staging.at(-1)?.name}): told ${JSON.stringify(said)}, laid again ${(waited / 1000).toFixed(2)} s after`,
);
await leaf.dispose();

import type { PlayerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";

import { PlayStore } from "../src/play/store.ts";
import { WorldClaims } from "../src/world/claims.ts";
import { landsOf } from "../src/world/land.ts";
import { WorldRegions } from "../src/world/regions.ts";

const CARTS = 16;
const ORDER = F.CARTS_MOST + 2;

function dockTile(y: F.Yard, not: readonly number[] = []): number {
  const [dx, dz] = y.land.depot;
  for (let r = 3; r < 40; r++)
    for (let z = dz - r; z <= dz + r; z++)
      for (const x of [dx - r, dx + r]) {
        const i = z * y.land.w + x;
        if (!not.includes(i) && F.refusal(y, F.LOADING, x, z, Infinity, 0) === null) return i;
      }
  return -1;
}

export const stageCarts = (asker: PlayerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const store = yield* PlayStore;
    const claims = yield* WorldClaims;
    const world = (yield* WorldRegions).now()?.world;
    const now = yield* Clock.currentTimeMillis;
    const saltby = world?.towns.findIndex((t) => t.name === "Saltby") ?? -1;
    if (world === undefined || saltby < 0) return { is: "no_saltby" };
    const held = yield* claims.all;
    let stone: { x: number; y: number } | null = null;
    for (const [k, c] of held.entries()) {
      const [row] = yield* sql<{ state: string; rev: number }>`
        SELECT state, rev FROM play_state WHERE player_id = ${c.playerId} AND game = 'works'
      `;
      if (row === undefined) continue;
      const y = F.decode(row.state, landsOf(row.state, yield* store.lands(F.landsNamed(row.state))));
      const towns = yield* claims.towns(c.playerId);
      if (y === null || towns === null) continue;
      F.FACTORY.advance(y, {
        now,
        player: { id: c.playerId, guest: false },
        seed: 0,
        room: 0,
        awards: [],
        postcards: {},
        world: towns,
      });
      if ((y.open.kinds[F.LOADING] ?? 0) === 0) continue;
      const firstAdded = y.routes.length;
      const first = dockTile(y);
      const docks = c.playerId === asker ? [first, dockTile(y, [first])] : [first];
      for (const i of docks) {
        if (i < 0) continue;
        const x = i % y.land.w;
        const z = Math.floor(i / y.land.w);
        const built = F.play(y, { do: "build", kind: F.LOADING, x, y: z, dir: 0, grade: 1, tick: y.tick });
        if (!("refused" in built)) F.sendToTown(y, null, i, saltby);
      }
      y.routes = y.routes.map((r, index) => {
        if (index < firstAdded) return r;
        const n = index - firstAdded;
        const carts = Math.min(CARTS, F.cartsMost(r.length));
        const round = F.routeRound(r.length, carts);
        const since = y.tick - Math.round(1.5 * round) - 37 * k;
        const spread = F.routeOf({ ...r, since: Math.max(0, since), phase: Math.max(0, -since) % round });
        spread.carts = carts;
        if (c.playerId === asker && n === 1) {
          for (let s = 0; s < 120; s++) F.push(spread, 1, F.item("stone"));
          for (let s = 0; s < 200; s++) F.push(spread, F.WAITING, F.item("stone"));
          F.push(spread, ORDER, 0);
          stone = { x: r.load % y.land.w, y: Math.floor(r.load / y.land.w) };
        }
        return spread;
      });
      yield* sql`
        UPDATE play_state SET state = ${F.encode(y)}, rev = ${row.rev + 1}
        WHERE player_id = ${c.playerId} AND game = 'works' AND rev = ${row.rev}
      `;
      yield* store.post(c.playerId, "works", row.rev + 1, JSON.stringify(F.postcard(y)), null);
    }
    return { is: "staged", saltby, stone };
  });

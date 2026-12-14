/**
 * The towns' orders on the play server (`play.ts`, `POST /test/play/orders`), for pictures: every yard on a home site
 * past tier 2's commission (the asker's and the neighbours') sends a loading dock to Saltby with sixteen carts already spread along the road, three
 * neighbours have given toward Saltby's order (two their whole share, one half of it), and the asker has a second dock
 * whose cart carries stone, which no order asks for and sells for half. Answers Saltby's place and that dock's tile.
 * With `{ "anyone": true }`, Saltby's order opened seven hours ago, so it is open to all (`F.capAt`).
 */
import type { PlayerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";

import { PlayStore } from "../src/play/store.ts";
import { WorldClaims } from "../src/world/claims.ts";
import { landsOf } from "../src/world/land.ts";
import { TownOrders } from "../src/world/orders.ts";
import { WorldRegions } from "../src/world/regions.ts";

const CARTS = 16;
/** A route's ring of the order its carts' loads were taken in (`kinds/rings.ts`). */
const ORDER = F.CARTS_MOST + 2;

/** The first tile from the depot outward where a loading dock may stand, but those in `not`. */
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

export const stageOrders = (asker: PlayerId, ops: readonly unknown[] = []) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const store = yield* PlayStore;
    const claims = yield* WorldClaims;
    const orders = yield* TownOrders;
    const world = (yield* WorldRegions).now()?.world;
    const now = yield* Clock.currentTimeMillis;
    const saltby = world?.towns.findIndex((t) => t.name === "Saltby") ?? -1;
    if (world === undefined || saltby < 0) return { is: "no_saltby" };
    const anyone = ops.some((op) => typeof op === "object" && op !== null && Reflect.get(op, "anyone") === true);
    const cart = ops.some((op) => typeof op === "object" && op !== null && Reflect.get(op, "cart") === true);
    const first = yield* orders.told(now);
    if (anyone && first[saltby])
      yield* sql`
        UPDATE town_orders SET posted_at = ${now - 7 * 60 * 60 * 1000} WHERE town = ${saltby} AND n = ${first[saltby].n}
      `;
    const told = anyone ? yield* orders.told(now) : first;
    const order = told[saltby];
    if (order === null || order === undefined) return { is: "no_order" };
    // Each member's share, as before the order opened to all.
    const shares = (first[saltby] ?? order).cap;
    let stone: { x: number; y: number } | null = null;
    let onArrival = 0;
    const held = yield* claims.all;
    for (const [k, c] of held.entries()) {
      const [row] = yield* sql<{ state: string; rev: number }>`
        SELECT state, rev FROM play_state WHERE player_id = ${c.playerId} AND game = 'works'
      `;
      if (row === undefined) continue;
      // Three neighbours have given: two their whole share, one half of it.
      if (c.playerId !== asker && k < 4) {
        const share = k < 2 ? 1 : 0.5;
        const gave = Object.fromEntries(
          Object.entries(shares).map(([name, n]) => [name, Math.floor(Number(n) * share)]),
        );
        const counted = Object.values(gave).reduce((a, b) => a + b, 0);
        onArrival += counted;
        yield* sql`
          INSERT INTO town_gifts (town, n, player_id, given, counted, at)
          VALUES (${saltby}, ${order.n}, ${c.playerId}, ${JSON.stringify(gave)}, ${counted}, ${now})
          ON CONFLICT DO NOTHING
        `;
      }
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
        world: { ...towns, orders: told },
      });
      // Only a yard past tier 2's commission has loading docks.
      if ((y.open.kinds[F.LOADING] ?? 0) === 0) continue;
      const first = dockTile(y);
      const docks = c.playerId === asker ? [first, dockTile(y, [first])] : [first];
      for (const i of docks) {
        if (i < 0) continue;
        const x = i % y.land.w;
        const z = Math.floor(i / y.land.w);
        const built = F.play(y, { do: "build", kind: F.LOADING, x, y: z, dir: 0, grade: 1, tick: y.tick });
        if (!("refused" in built)) F.sendToTown(y, null, i, saltby);
      }
      // Sixteen carts a route, begun a round and a half ago so they are spread along the road.
      y.routes = y.routes.map((r, n) => {
        const since = y.tick - Math.round(1.5 * F.routeRound(r.length, CARTS)) - 37 * k;
        const spread = F.routeOf({ ...r, since });
        spread.carts = CARTS;
        if (cart && c.playerId === asker && n === 0) {
          // The post visit reads the receipt before the kite game. Make the first tick
          // due when Leaf opens the yard, so a fast sign-in cannot miss the delivery
          // and leave it waiting for the next save. The cart still earns its pay in play.
          const name = Object.keys(shares).find((key) => Number(shares[key]) >= 20);
          const item = name === undefined ? null : F.itemNamed(name);
          if (item === null) throw new Error("No order for 20 goods");
          y.at -= F.TICK_MS;
          const load = F.routeOf({ ...r, since: y.tick, phase: F.oneWay(r.length) - 1 });
          load.carts = CARTS;
          for (let s = 0; s < 20; s++) F.push(load, 1, item);
          onArrival += 20;
          F.push(load, ORDER, 0);
          return load;
        }
        if (c.playerId === asker && n === 1) {
          // The asker's second route: stone on its first cart and waiting at its dock, which Saltby never asks for.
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
      // Its postcard as a keep writes it, so everyone's map has its carts.
      yield* store.post(c.playerId, "works", row.rev + 1, JSON.stringify(F.postcard(y)), null);
    }
    return { is: "staged", saltby, stone, onArrival };
  });

/**
 * The towns' orders on the play server (`play.ts`, `POST /test/play/orders`), for pictures: every yard on a home site
 * past tier 2's commission (the asker's and the neighbours') sends a loading dock to Saltby with up to sixteen carts already spread along the road, three
 * neighbours have given different goods toward Saltby's order, and the asker has a second dock
 * whose cart carries stone, which no order asks for and sells for half. Answers Saltby's place and that dock's tile.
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
    const cart = ops.some((op) => typeof op === "object" && op !== null && Reflect.get(op, "cart") === true);
    const held = yield* claims.all;
    // The first order is a neighbour's. For the later market also show the player's receipt.
    const fills = ops.find((op) => typeof op === "object" && op !== null && "flowers" in op);
    if (typeof fills === "object" && fills !== null && "flowers" in fills) {
      const count = fills.flowers === 1 ? 1 : 8;
      const player = count === 1 ? (held.find((c) => c.playerId !== asker)?.playerId ?? asker) : asker;
      const town = world.towns.findIndex((t) => t.kind === "capital");
      for (let i = 0; i < count; i++) {
        const open = (yield* orders.told(now, player))[town];
        if (!open) throw new Error("No capital order");
        const [name] = Object.keys(open.want);
        if (!name) throw new Error("Missing goods");
        const gave = { [name]: open.limit };
        yield* sql.withTransaction(orders.keep(player, JSON.stringify({ gifts: [{ town, n: open.n, gave }] }), now));
      }
    }
    const told = yield* orders.told(now);
    const order = told[saltby];
    if (order === null || order === undefined) return { is: "no_order" };
    const shares = order.want;
    const choices = Object.keys(shares);
    let stone: { x: number; y: number } | null = null;
    let onArrival = 0;
    for (const [k, c] of held.entries()) {
      const [row] = yield* sql<{ state: string; rev: number }>`
        SELECT state, rev FROM play_state WHERE player_id = ${c.playerId} AND game = 'works'
      `;
      if (row === undefined) continue;
      // The order still has room for a delivery by the member playing.
      if (c.playerId !== asker && k < 4) {
        const name = choices[k % choices.length];
        if (!name) throw new Error("Missing order goods");
        const counted = 12 + k * 5;
        const gave = { [name]: counted };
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
      if (
        c.playerId === asker &&
        ops.some((op) => typeof op === "object" && op !== null && Reflect.get(op, "receipt") === true)
      ) {
        const name = choices[0];
        if (!name) throw new Error("Missing order goods");
        y.gifts = [{ town: saltby, n: order.n, gave: F.untally({ [name]: 20 }, 20) }];
        yield* sql.withTransaction(orders.keep(asker, JSON.stringify(F.postcard(y)), now));
      }
      // Only a yard past tier 2's commission has loading docks.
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
      // Only the new Saltby routes get staged freight. Keep the visit's own routes intact.
      y.routes = y.routes.map((r, index) => {
        if (index < firstAdded) return r;
        const n = index - firstAdded;
        const carts = Math.min(CARTS, F.cartsMost(r.length));
        const round = F.routeRound(r.length, carts);
        // In a young yard, put the part of the trip before tick zero into the cart's starting position.
        const since = y.tick - Math.round(1.5 * round) - 37 * k;
        const spread = F.routeOf({ ...r, since: Math.max(0, since), phase: Math.max(0, -since) % round });
        spread.carts = carts;
        if (cart && c.playerId === asker && n === 0) {
          // The post visit reads the receipt before the kite game. Make the first tick
          // due when Leaf opens the yard, so a fast sign-in cannot miss the delivery
          // and leave it waiting for the next save. The cart still earns its pay in play.
          const name = Object.keys(shares).find((key) => Number(shares[key]) >= 20);
          const item = name === undefined ? null : F.itemNamed(name);
          if (item === null) throw new Error("No order for 20 goods");
          y.at -= F.TICK_MS;
          const load = F.routeOf({ ...r, since: y.tick, phase: F.oneWay(r.length) - 1 });
          load.carts = carts;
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

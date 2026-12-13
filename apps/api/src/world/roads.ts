/**
 * The Guild Works' road upgrades (13-12, the lead): every road of the world (`roadsOf`: a run of road edges between
 * junctions and ends, keyed by its lowest edge index) takes Coins from any member, and goods of the town it leads to,
 * counted from what members sell to that town's building (`TownOrders.keep`, leaf#841's counts: what a town builds with
 * is what its road takes). Its step is the most steps both have paid for (`F.roadState`); carts cross its edges
 * `F.fasterAt(step)` times as fast, everyone's: Leaf tells every yard its ways that much shorter (`faster`, read by
 * `WorldClaims` as it works out a site's roads), and the rules time a cart by the length told. A road is finished when a
 * cart crosses it in a tile's time (`F.mostSteps`). No Leaf moves; a gift is a Coins entry keyed by the member's own id
 * for it, so sent twice it moves once. Shut (`WORLD_ROADS` off), nothing is given and no goods are counted; steps reached
 * stay. Given totals are kept by road key; should the world grow two roads into one, what each was given adds up.
 */
import type { PlayerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { type Road, roadsOf } from "@sequoia-leaf/world";
import { Context, Effect, Layer, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AppConfig } from "../config.ts";
import { Coins } from "../play/coins.ts";
import { PlayerUuid } from "../wire.ts";
import { WorldRegions } from "./regions.ts";

/** What the Coins entry of a gift to a road says. */
export const ROAD_GIFT = "Given to a road";

/** The key of a member's gift to a road: their own id for it, so a gift sent twice moves once. */
export const roadGiftKey = (road: number, player: PlayerId, id: string): string => `works:road:${road}:${player}:${id}`;

/** Why a gift to a road was refused, as the route answers it (`RoadRefused`). */
export type RoadCode = "roads_shut" | "no_such_road" | "finished" | "bad_amount" | "not_enough_coins";

/** What a road reports, to everyone: its key, town, length, step and speed, whether finished, what the next step still asks, all given, how many gave, and yours. */
export interface RoadShown {
  readonly road: number;
  readonly town: number | null;
  readonly length: number;
  readonly step: number;
  readonly faster: number;
  readonly finished: boolean;
  /** What the next step still asks: Coins, and goods worth Coins at the depot's price; null once finished. */
  readonly next: { readonly coins: number; readonly goods: number } | null;
  /** All members have given: Coins, goods by thing, and those goods' worth in whole Coins. */
  readonly given: { readonly coins: number; readonly goods: Record<string, number>; readonly worth: number };
  readonly members: number;
  readonly yours: { readonly coins: number; readonly goods: Record<string, number>; readonly worth: number };
}

const CoinsRow = Schema.Struct({ road: Schema.Int, playerId: PlayerUuid, coins: Schema.Int });
const GoodsRow = Schema.Struct({ road: Schema.Int, playerId: PlayerUuid, thing: Schema.String, given: Schema.Int });

/** What one member, or all, have given a road. */
interface Given {
  coins: number;
  readonly goods: F.Counts;
}
const none = (): Given => ({ coins: 0, goods: new Float64Array(F.ITEM_COUNT) });

export class WorldRoads extends Context.Service<
  WorldRoads,
  {
    /** Every road of the world as grown so far, as the member `player` is shown it. */
    readonly shown: (player: PlayerId) => Effect.Effect<readonly RoadShown[]>;
    /** A member's gift of `coins` Coins to road `road`, under their own `id` for it: the road after, or why not. */
    readonly give: (
      player: PlayerId,
      road: number,
      coins: number,
      id: string,
      now: number,
    ) => Effect.Effect<{ readonly road: RoadShown } | { readonly refused: RoadCode }>;
    /** `sold` more of thing `thing` a member sold to town `town`'s building: counted for that town's road with the least step. Inside the keep's transaction. */
    readonly sold: (player: PlayerId, town: number, thing: string, sold: number, now: number) => Effect.Effect<void>;
    /** How many times as fast carts cross edge `edge` of the world: its road's (`F.fasterAt`), 1 off a road. */
    readonly faster: (edge: number) => number;
    /** A number that changes whenever any road's step does: ways worked out before are worked out again. */
    readonly version: () => number;
  }
>()("leaf/WorldRoads") {
  static readonly layer = Layer.effect(
    WorldRoads,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const coins = yield* Coins;
      const regions = yield* WorldRegions;
      const { worldOpen, worldRoads } = yield* AppConfig;
      const coinRows = SqlSchema.findAll({
        Request: Schema.Void,
        Result: CoinsRow,
        execute: () => sql`SELECT road, player_id AS playerId, coins FROM road_coins`,
      });
      const goodsRows = SqlSchema.findAll({
        Request: Schema.Void,
        Result: GoodsRow,
        execute: () => sql`SELECT road, player_id AS playerId, thing, given FROM road_goods`,
      });
      /** What each member has given each road key, as stored: road key, then member. */
      const given = new Map<number, Map<string, Given>>();
      const of = (road: number, player: string): Given => {
        const by = given.get(road) ?? new Map<string, Given>();
        given.set(road, by);
        const g = by.get(player) ?? none();
        by.set(player, g);
        return g;
      };
      /** Everything given, read again from the tables (a few rows a road and member), and each edge's speed after. */
      const load = Effect.gen(function* () {
        const [cs, gs] = [yield* coinRows(undefined), yield* goodsRows(undefined)];
        given.clear();
        for (const r of cs) of(r.road, r.playerId).coins += r.coins;
        for (const r of gs) {
          const k = F.itemNamed(r.thing);
          if (k !== null) of(r.road, r.playerId).goods[k] = (of(r.road, r.playerId).goods[k] ?? 0) + r.given;
        }
        refresh();
      }).pipe(Effect.orDie);

      /** The world's roads as grown so far, worked out once a growth. */
      const cached: { grown: number; roads: readonly Road[] } = { grown: -1, roads: [] };
      const roads = (): readonly Road[] => {
        const country = regions.now();
        if (country === null) return [];
        if (cached.grown !== country.regions.length)
          Object.assign(cached, { grown: country.regions.length, roads: roadsOf(country.world) });
        return cached.roads;
      };
      /** What each member has given a road: every key stored that is one of its edges. */
      const byMember = (r: Road): Map<string, Given> => {
        const out = new Map<string, Given>();
        for (const [key, by] of given) {
          if (!r.edges.includes(key)) continue;
          for (const [player, g] of by) {
            const sum = out.get(player) ?? none();
            sum.coins += g.coins;
            for (const k of F.ALL_ITEMS) sum.goods[k] = (sum.goods[k] ?? 0) + (g.goods[k] ?? 0);
            out.set(player, sum);
          }
        }
        return out;
      };
      const total = (r: Road): Given => {
        const sum = none();
        for (const g of byMember(r).values()) {
          sum.coins += g.coins;
          for (const k of F.ALL_ITEMS) sum.goods[k] = (sum.goods[k] ?? 0) + (g.goods[k] ?? 0);
        }
        return sum;
      };
      const stateOf = (r: Road): F.RoadState => {
        const t = total(r);
        return F.roadState(r.length, t.coins, F.goodsWorth(t.goods));
      };

      /** Each edge's speed, worked out again when a step changes: the version is the sum of every road's step. */
      const speeds: { version: number; grown: number; by: Map<number, number> } = {
        version: -1,
        grown: -1,
        by: new Map(),
      };
      const refresh = (): void => {
        const all = roads();
        const by = new Map<number, number>();
        let version = 0;
        for (const r of all) {
          const s = stateOf(r);
          version += s.step;
          if (s.step > 0) for (const e of r.edges) by.set(e, s.faster);
        }
        Object.assign(speeds, { version, grown: cached.grown, by });
      };
      yield* load;
      const faster = (edge: number): number => {
        roads();
        if (speeds.grown !== cached.grown) refresh();
        return speeds.by.get(edge) ?? 1;
      };
      const version = (): number => {
        roads();
        if (speeds.grown !== cached.grown) refresh();
        return speeds.version * 1000 + cached.grown;
      };

      const shownOf = (r: Road, player: PlayerId): RoadShown => {
        const members = byMember(r);
        const all = total(r);
        const mine = members.get(player) ?? none();
        const s = F.roadState(r.length, all.coins, F.goodsWorth(all.goods));
        return {
          road: r.key,
          town: r.town,
          length: Math.round(r.length),
          step: s.step,
          faster: s.faster,
          finished: s.finished,
          next: s.next === null ? null : { coins: s.next.coins, goods: Math.ceil(s.next.goods / F.MILLI) },
          given: { coins: all.coins, goods: F.tally(all.goods), worth: Math.floor(F.goodsWorth(all.goods) / F.MILLI) },
          members: [...members.values()].filter((g) => g.coins > 0 || g.goods.some((n) => n > 0)).length,
          yours: {
            coins: mine.coins,
            goods: F.tally(mine.goods),
            worth: Math.floor(F.goodsWorth(mine.goods) / F.MILLI),
          },
        };
      };
      const shown = (player: PlayerId) => Effect.map(load, () => roads().map((r) => shownOf(r, player)));

      const give = (player: PlayerId, road: number, amount: number, id: string, now: number) =>
        Effect.gen(function* () {
          if (!worldOpen || !worldRoads) return { refused: "roads_shut" as const };
          const r = roads().find((x) => x.key === road);
          if (r === undefined) return { refused: "no_such_road" as const };
          if (!Number.isSafeInteger(amount) || amount <= 0 || id.length === 0 || id.length > 64)
            return { refused: "bad_amount" as const };
          if (stateOf(r).finished) return { refused: "finished" as const };
          const done = yield* sql.withTransaction(
            Effect.gen(function* () {
              if ((yield* coins.balance(player)) < amount) return "not_enough_coins" as const;
              const posted = yield* coins.post(
                player,
                { amount: -amount, reason: ROAD_GIFT, game: "works", key: roadGiftKey(road, player, id), free: true },
                now,
              );
              if (posted.status === "duplicate") return "again" as const;
              yield* sql`
                INSERT INTO road_coins (road, player_id, coins, at) VALUES (${road}, ${player}, ${amount}, ${now})
                ON CONFLICT (road, player_id) DO UPDATE SET coins = coins + excluded.coins, at = excluded.at
              `;
              return "given" as const;
            }),
          );
          if (done === "not_enough_coins") return { refused: done };
          yield* load;
          return { road: shownOf(r, player) };
        }).pipe(Effect.orDie);

      const sold = (player: PlayerId, town: number, thing: string, more: number, now: number) =>
        Effect.gen(function* () {
          if (!worldOpen || !worldRoads || F.itemNamed(thing) === null || more <= 0) return;
          // The town's roads, the one with the least step first, then by key: a town's goods go where they help most.
          const r = roads()
            .filter((x) => x.town === town && !stateOf(x).finished)
            .toSorted((a, b) => stateOf(a).step - stateOf(b).step || a.key - b.key)[0];
          if (r === undefined) return;
          yield* sql`
            INSERT INTO road_goods (road, player_id, thing, given, at) VALUES (${r.key}, ${player}, ${thing}, ${more}, ${now})
            ON CONFLICT (road, player_id, thing) DO UPDATE SET given = given + excluded.given, at = excluded.at
          `;
          yield* load;
        }).pipe(Effect.orDie);

      return WorldRoads.of({ shown, give, sold, faster, version });
    }),
  );
}

/** The shopkeepers. A finished job leaves a sign in the member's collection. Changing a sign
 * is a separate, reversible choice. Neither operation reads or rewrites a factory save. */
import type { PlayerId } from "@sequoia-leaf/core";
import { keeperJob, sameSign, shopsAt, type ShopSign, type Signs } from "@sequoia-leaf/core/keepers.ts";
import { atCounter } from "@sequoia-leaf/country/city/interactions/counters.ts";
import { Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import type { KeeperBody } from "../api/schemas.ts";
import { Live } from "../live/live.ts";
import { WorldClaims } from "./claims.ts";
import { TownOrders } from "./orders.ts";
import { PostRuns } from "./post.ts";
import { WorldRegions } from "./regions.ts";

const Sign = Schema.Struct({ town: Schema.Int, shop: Schema.Int });

export const keepers = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const claims = yield* WorldClaims;
  const live = yield* Live;
  const orders = yield* TownOrders;
  const post = yield* PostRuns;
  const regions = yield* WorldRegions;

  const earned = SqlSchema.findAll({
    Request: Schema.String,
    Result: Sign,
    execute: (player) => sql`SELECT town, shop FROM market_signs WHERE player_id = ${player} ORDER BY town, shop`,
  });
  const hung = SqlSchema.findOneOption({
    Request: Schema.String,
    Result: Sign,
    execute: (player) => sql`SELECT town, shop FROM depot_sign WHERE player_id = ${player} AND shop IS NOT NULL`,
  });
  const stop = SqlSchema.findOneOption({
    Request: Schema.String,
    Result: Schema.Struct({ town: Schema.Int, arrivesAt: Schema.Int }),
    execute: (player) => sql`SELECT town, arrives_at AS arrivesAt FROM market_stop WHERE player_id = ${player}`,
  });
  const signs = (player: PlayerId): Effect.Effect<Signs> =>
    Effect.gen(function* () {
      return { earned: yield* earned(player), hung: Option.getOrNull(yield* hung(player)) };
    }).pipe(Effect.orDie);

  const hang = (player: PlayerId, sign: ShopSign | null) => sql`
    INSERT INTO depot_sign (player_id, town, shop) VALUES (${player}, ${sign?.town ?? null}, ${sign?.shop ?? null})
    ON CONFLICT (player_id) DO UPDATE SET town = excluded.town, shop = excluded.shop
  `;

  const change = (player: PlayerId, job: typeof KeeperBody.Type, now: number) =>
    sql
      .withTransaction(
        Effect.gen(function* () {
          if ((yield* claims.mine(player)) === null) return { refused: "no_home" as const };
          const before = yield* signs(player);
          if (job.action === "clear") {
            yield* hang(player, null);
          } else if (job.action === "hang") {
            if (!before.earned.some((s) => sameSign(s, job))) return { refused: "not_earned" as const };
            yield* hang(player, job);
          } else {
            if (before.earned.some((s) => sameSign(s, job))) return before;
            const { town, shop } = job;
            if (!regions.now()?.world.towns[town] || !keeperJob(job, job.moves)?.solved)
              return { refused: "unfinished" as const };
            const present = live.onFoot(player, (w) => atCounter(w, job));
            if (present === false) return { refused: "away" as const };
            if (present === undefined) {
              const here = Option.getOrNull(yield* stop(player));
              if (here?.town !== town || here.arrivesAt > now) return { refused: "away" as const };
            }
            const letter = yield* post.shown(player, now);
            if (letter.riding) return { refused: "away" as const };
            const marks = yield* orders.marks(town);
            if (shop >= shopsAt(marks)) return { refused: "shop_shut" as const };
            yield* sql`
              INSERT INTO market_signs (player_id, town, shop, earned_at) VALUES (${player}, ${town}, ${shop}, ${now})
              ON CONFLICT (player_id, town, shop) DO NOTHING
            `;
          }
          return yield* signs(player);
        }),
      )
      .pipe(Effect.orDie);

  return { signs, change };
});

/** Carry every edition over when linking a guest. An explicit choice, including no sign,
 * on the account being kept wins. The choice cannot outlive the sign it points at. */
export const moveSigns = (sql: SqlClient.SqlClient, from: PlayerId, into: PlayerId) =>
  Effect.gen(function* () {
    yield* sql`
      INSERT INTO market_signs (player_id, town, shop, earned_at)
      SELECT ${into}, town, shop, earned_at FROM market_signs WHERE player_id = ${from}
      ON CONFLICT (player_id, town, shop) DO UPDATE SET earned_at = min(earned_at, excluded.earned_at)
    `;
    yield* sql`
      INSERT INTO depot_sign (player_id, town, shop)
      SELECT ${into}, town, shop FROM depot_sign WHERE player_id = ${from}
      ON CONFLICT (player_id) DO NOTHING
    `;
    yield* sql`
      INSERT INTO market_stop (player_id, town, arrives_at)
      SELECT ${into}, town, arrives_at FROM market_stop WHERE player_id = ${from}
      ON CONFLICT (player_id) DO NOTHING
    `;
    yield* sql`DELETE FROM depot_sign WHERE player_id = ${from}`;
    yield* sql`DELETE FROM market_signs WHERE player_id = ${from}`;
    yield* sql`DELETE FROM market_stop WHERE player_id = ${from}`;
  });

import { Clock, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { Coins } from "../src/play/coins.ts";
import { PlayerUuid } from "../src/wire.ts";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const coins = yield* Coins;
  const now = yield* Clock.currentTimeMillis;
  const runs = yield* SqlSchema.findAll({
    Request: Schema.Void,
    Result: Schema.Struct({ player: PlayerUuid, origin: Schema.Int, n: Schema.Int }),
    execute: () => sql`
      WITH RECURSIVE runs(player, origin, n, delivered) AS (
        SELECT player_id, origin, n, delivered_at IS NOT NULL FROM post_runs WHERE covered_at IS NULL
        UNION
        SELECT m.into_id, r.origin, r.n, r.delivered FROM runs r JOIN merges m ON m.from_id = r.player
      )
      SELECT player, origin, n FROM runs
      WHERE NOT EXISTS (SELECT 1 FROM merges WHERE from_id = player)
      GROUP BY player, origin, n HAVING max(delivered) = 0
    `,
  })();
  for (const { player, origin, n } of runs) {
    const key = `works:post:${player}:${origin}:${n}`;
    yield* coins.post(player, { amount: 120, reason: "A post run delivered", game: "works", key, free: true }, now);
  }
}).pipe(Effect.provide(Coins.layer));

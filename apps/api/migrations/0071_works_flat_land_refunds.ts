import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// The second land refund (`world/land-refund.ts`, 13-12: land stops rising at step 10): one row a player, written when it
// is settled, with the Coins paid (0 for a yard that owed nothing, so it is not worked out again), and `told_at` when
// their page said it (null till then). The first refund's table stays as it is: what it paid counts as paid back.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE works_flat_land_refunds (
      player_id TEXT    PRIMARY KEY,
      coins     INTEGER NOT NULL CHECK (coins >= 0),
      at        INTEGER NOT NULL,
      told_at   INTEGER
    ) STRICT
  `;
});

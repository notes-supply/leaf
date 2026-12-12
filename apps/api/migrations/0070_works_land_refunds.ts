import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// The one-time land refund (`world/land-refund.ts`): one row a player, written when it is settled, with the Coins paid
// (0 for a yard that owed nothing, so it is not worked out again), and `told_at` when their page said it (null till
// then). Who might be owed is read from the ledger's plot purchases, which the index keeps to a handful of rows.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE works_land_refunds (
      player_id TEXT    PRIMARY KEY,
      coins     INTEGER NOT NULL CHECK (coins >= 0),
      at        INTEGER NOT NULL,
      told_at   INTEGER
    ) STRICT
  `;
  yield* sql`
    CREATE INDEX coin_entries_plots ON coin_entries (player_id, at)
    WHERE reason IN ('A plot for the Works', 'works_plot')
  `;
});

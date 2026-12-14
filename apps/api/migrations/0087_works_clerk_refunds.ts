import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// The order clerk's refund (`world/land-refund.ts`, 14-12: the clerk costs no more than tier 8's cheapest research). The
// players whose yard knew the clerk when it got cheaper, read from their saves once, here (`works_clerk_owed`): a yard that
// finishes it later pays the new price and is owed nothing. Then one row a player once it is settled
// (`works_clerk_refunds`), as the felling refund's: the Coins paid, and `told_at` when their page said it (null till then).
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TABLE works_clerk_owed (player_id TEXT PRIMARY KEY) STRICT`;
  yield* sql`
    INSERT INTO works_clerk_owed (player_id)
    SELECT player_id FROM play_state
    WHERE game = 'works' AND json_valid(state)
      AND EXISTS (SELECT 1 FROM json_each(state, '$.done') WHERE value = 'clerk')
  `;
  yield* sql`
    CREATE TABLE works_clerk_refunds (
      player_id TEXT    PRIMARY KEY,
      coins     INTEGER NOT NULL CHECK (coins >= 0),
      at        INTEGER NOT NULL,
      told_at   INTEGER
    ) STRICT
  `;
});

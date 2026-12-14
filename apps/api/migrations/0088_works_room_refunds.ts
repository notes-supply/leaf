import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// A separate receipt for the saving on home plots from tier 3. Earlier receipts stay paid.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE works_room_refunds (
      player_id TEXT    PRIMARY KEY,
      coins     INTEGER NOT NULL CHECK (coins >= 0),
      at        INTEGER NOT NULL,
      told_at   INTEGER
    ) STRICT
  `;
});

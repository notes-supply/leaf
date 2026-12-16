import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// A key belongs to a player. Parking is part of a live trip and never changes the yard or its delivery routes.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE works_buggies (
      player_id TEXT PRIMARY KEY,
      paint TEXT NOT NULL,
      built_at INTEGER NOT NULL
    ) STRICT
  `;
});

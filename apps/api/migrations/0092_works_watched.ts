import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// One writer leaves its successor only a short list of yards to read first.
// No state lives here. Losing the list just means an ordinary cold open.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE works_watched (
      player_id TEXT PRIMARY KEY,
      asked_at INTEGER NOT NULL
    ) STRICT, WITHOUT ROWID
  `;
});

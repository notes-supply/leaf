import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// Append-only. The newest entry wins. Null restores the deployment's setting.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE world_switches (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL CHECK (name IN ('WORLD_OUTPOSTS', 'WORLD_GROW')),
      value INTEGER CHECK (value IN (0, 1)),
      at INTEGER NOT NULL
    ) STRICT
  `;
});

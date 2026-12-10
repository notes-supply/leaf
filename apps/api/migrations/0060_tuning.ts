import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// Runtime data staff change without a deploy (`src/tuning/tuning.ts`): one row a name, its value as
// JSON. No row, or a row whose value is NULL, means the name's default in code. `rev` counts writes.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE tuning (
      name  TEXT    PRIMARY KEY,
      value TEXT,
      rev   INTEGER NOT NULL,
      at    INTEGER NOT NULL,
      by    TEXT    NOT NULL
    ) STRICT
  `;
});

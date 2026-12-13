import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// A town board reads the member's book, including letters from earlier accounts they linked.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE INDEX merges_into ON merges (into_id, from_id)`;
  // A run can already have been delivered on the other account. Keep the spare copy
  // without counting another arrival or occupying the one place for a letter in transit.
  yield* sql`ALTER TABLE post_runs ADD COLUMN covered_at INTEGER`;
  yield* sql`DROP INDEX post_runs_riding`;
  yield* sql`
    CREATE UNIQUE INDEX post_runs_riding ON post_runs (player_id)
    WHERE delivered_at IS NULL AND covered_at IS NULL
  `;
});

import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// A plot owner's building follows the owner across yard moves. Linking two
// logins can leave the same player with two offices. Preserve both keys.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE works_offices (
      id         INTEGER PRIMARY KEY,
      player_id  TEXT NOT NULL,
      rev        INTEGER NOT NULL DEFAULT 1 CHECK (rev > 0),
      building   TEXT NOT NULL CHECK (json_valid(building))
    ) STRICT
  `;
  yield* sql`CREATE INDEX works_offices_player ON works_offices (player_id)`;
});

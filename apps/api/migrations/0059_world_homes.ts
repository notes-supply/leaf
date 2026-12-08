import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// Who holds which home site of the world (`packages/world`): one row a claim. The database holds
// both rules: a site has one holder (the key) and a player one site (unique). `moved_at` is when
// the holder came to this site, taken or moved to, for the one move a minute. `world_claims`
// (migration 55) was the old country's, tied to its land records, and is left unread.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE world_homes (
      site      INTEGER PRIMARY KEY,
      player_id TEXT    NOT NULL UNIQUE,
      moved_at  INTEGER NOT NULL
    ) STRICT
  `;
});

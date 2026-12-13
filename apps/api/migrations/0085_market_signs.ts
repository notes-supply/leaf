import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// A job in one town earns its sign once. Which one is on the depot is the member's choice.
// Both live outside the factory save. A stop contains just the latest destination and arrival,
// never a route or a history of where a member has been.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE market_signs (
      player_id TEXT NOT NULL,
      town INTEGER NOT NULL CHECK (town >= 0),
      shop INTEGER NOT NULL CHECK (shop >= 0),
      earned_at INTEGER NOT NULL,
      PRIMARY KEY (player_id, town, shop)
    ) STRICT, WITHOUT ROWID
  `;
  yield* sql`
    CREATE TABLE depot_sign (
      player_id TEXT PRIMARY KEY,
      town INTEGER,
      shop INTEGER,
      CHECK ((town IS NULL) = (shop IS NULL)),
      FOREIGN KEY (player_id, town, shop) REFERENCES market_signs(player_id, town, shop)
    ) STRICT, WITHOUT ROWID
  `;
  yield* sql`
    CREATE TABLE market_stop (
      player_id TEXT PRIMARY KEY,
      town INTEGER NOT NULL,
      arrives_at INTEGER NOT NULL
    ) STRICT, WITHOUT ROWID
  `;
  // A rider already at the box when the shops open needn't ride again.
  yield* sql`
    INSERT INTO market_stop (player_id, town, arrives_at)
    SELECT player_id, dest, delivered_at FROM (
      SELECT player_id, dest, delivered_at,
        row_number() OVER (PARTITION BY player_id ORDER BY delivered_at DESC, origin, n) AS latest
      FROM post_runs WHERE delivered_at IS NOT NULL AND covered_at IS NULL
    ) WHERE latest = 1
  `;
});

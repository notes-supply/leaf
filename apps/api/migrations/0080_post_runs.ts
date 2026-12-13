import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// Post runs (`world/post.ts`): each member's run `n` from a town's square (`origin`, by its place) to the town it was
// addressed to (`dest`), started at `started_at` and on the road until `arrives_at` (Leaf's clock, ms), delivered at
// `delivered_at` (null while riding) and what it paid. One row a member, origin and run, so a run is ridden and paid once;
// at most one riding a member. What each town has received from every member, counted as each run is delivered.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE post_runs (
      player_id    TEXT    NOT NULL,
      origin       INTEGER NOT NULL CHECK (origin >= 0),
      n            INTEGER NOT NULL CHECK (n >= 1),
      dest         INTEGER NOT NULL CHECK (dest >= 0),
      started_at   INTEGER NOT NULL,
      arrives_at   INTEGER NOT NULL,
      delivered_at INTEGER,
      paid         INTEGER NOT NULL DEFAULT 0 CHECK (paid >= 0),
      PRIMARY KEY (player_id, origin, n)
    ) STRICT, WITHOUT ROWID
  `;
  yield* sql`CREATE UNIQUE INDEX post_runs_riding ON post_runs (player_id) WHERE delivered_at IS NULL`;
  yield* sql`
    CREATE TABLE post_received (
      town     INTEGER PRIMARY KEY CHECK (town >= 0),
      received INTEGER NOT NULL CHECK (received >= 0)
    ) STRICT
  `;
});

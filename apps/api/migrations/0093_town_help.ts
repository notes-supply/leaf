import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// A receipt is also the grant. Earlier open gifts get theirs when that order fills.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE town_gifts ADD COLUMN help INTEGER NOT NULL DEFAULT 0 CHECK (help >= 0)`;
  yield* sql`CREATE INDEX town_help ON town_gifts (player_id, help) WHERE help > 0`;
  yield* sql`CREATE INDEX town_open ON town_orders (town, n) WHERE filled_at IS NULL`;
});

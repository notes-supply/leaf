import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// What each member's yard has sold to each town's building (`world/orders.ts`), by thing: the most its postcard has
// said, so a save told again or late adds nothing. A town's public count of a thing is the sum over members.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE town_built (
      town      INTEGER NOT NULL,
      thing     TEXT    NOT NULL,
      player_id TEXT    NOT NULL,
      sold      INTEGER NOT NULL CHECK (sold >= 0),
      at        INTEGER NOT NULL,
      PRIMARY KEY (town, thing, player_id)
    ) STRICT, WITHOUT ROWID
  `;
  yield* sql`CREATE INDEX town_built_players ON town_built (player_id)`;
});

import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// A field book follows the player between the street, yard and country.
// Factory saves, vehicle ownership, balances and deliveries are separate.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE works_travellers (
      player_id TEXT PRIMARY KEY,
      journal TEXT NOT NULL CHECK (json_valid(journal))
    ) STRICT
  `;
});

import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// When a home was moved to its site (`docs/COUNTRY.md` 8, moving a home): null for one taken first,
// never moved. A home may be moved again once a day has passed since.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE world_claims ADD COLUMN moved_at INTEGER`;
});

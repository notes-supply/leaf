import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// A projection of a Works yard for the world's reserve. An old writer, a merge or a
// yard that predates these columns leaves no matching revision. The grower fills it in.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE play_state ADD COLUMN estate_w INTEGER`;
  yield* sql`ALTER TABLE play_state ADD COLUMN estate_h INTEGER`;
  yield* sql`ALTER TABLE play_state ADD COLUMN estate_rev INTEGER`;
});

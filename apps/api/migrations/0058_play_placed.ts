import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// How many times each player's state has been set on a land by a change from outside its game's
// commands (a home taken or moved; a merge counts one past both yards'): what a page names with every
// batch beside the land, so that one read before a placing, a move back to the same site included,
// has none of its batch done. 0 for a state never placed.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE play_state ADD COLUMN placed INTEGER NOT NULL DEFAULT 0`;
});

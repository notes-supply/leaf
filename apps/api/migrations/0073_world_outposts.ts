import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// Who holds which outpost gate of the world (`world/claims.ts`): one row an outpost, the site its key, so a gate has one
// holder. A player's homes stay in `world_homes`; their outposts (at most `OUTPOST_TIERS`' count, the rules' bound) are
// here, each written in the transaction that writes the yard holding it. `taken_at` is since when it is held. Nothing
// expires a row: only its holder gives it up, or a merge that keeps the other yard (`players/merge.ts`).
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE world_outposts (
      site      INTEGER PRIMARY KEY,
      player_id TEXT    NOT NULL,
      taken_at  INTEGER NOT NULL
    ) STRICT
  `;
  yield* sql`CREATE INDEX world_outposts_player ON world_outposts (player_id)`;
});

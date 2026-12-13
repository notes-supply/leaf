import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// Each Works yard whose land the sweep looked at for ground inside its home's outline on no plot (`world/holes.ts`), one
// row a player: `state` the yard as it was the moment its land's holes were filled, written in the transaction that
// filled them, so a fill can be undone by hand; null for a land found whole. A land held by the gate has no row and is
// looked at again on a later release.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE works_filled (
      player_id TEXT    PRIMARY KEY,
      state     TEXT,
      at        INTEGER NOT NULL
    ) STRICT
  `;
});

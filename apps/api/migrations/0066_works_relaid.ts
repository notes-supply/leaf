import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// Each Works yard of before the world as it was the moment it was laid again round what it built (`world/relay.ts`), one
// row a player, written in the transaction that re-laid it: so any re-lay can be undone by hand. `housed` is 1 where Leaf
// picked its home as it did, and `returned` the pieces the land could not hold, given back (JSON, by kind's name and
// count): the page says each once. Dropped once no yard of
// before the world is left (the guild land's reader goes with it).
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE works_relaid (
      player_id TEXT    PRIMARY KEY,
      state     TEXT    NOT NULL,
      housed    INTEGER NOT NULL,
      returned  TEXT    NOT NULL,
      at        INTEGER NOT NULL
    ) STRICT
  `;
});

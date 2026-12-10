import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// Items players hold (`src/items/`), as rows, never a blob. `item_holdings` is one row a player and item:
// `count` is the charges left (1 for an item kept for good, 0 once the charges ran out), `bought` the
// purchases made, so the next is `bought + 1` (its ledger key is `item:<player>:<item>:<n>`).
// `item_worn` is the item worn in each slot, one a slot.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE item_holdings (
      player_id TEXT    NOT NULL,
      item_id   TEXT    NOT NULL,
      count     INTEGER NOT NULL CHECK (count >= 0),
      bought    INTEGER NOT NULL CHECK (bought >= 0),
      at        INTEGER NOT NULL,
      PRIMARY KEY (player_id, item_id)
    ) STRICT
  `;
  yield* sql`CREATE INDEX item_holdings_item ON item_holdings (item_id) WHERE count > 0`;
  yield* sql`
    CREATE TABLE item_worn (
      player_id TEXT NOT NULL,
      slot      TEXT NOT NULL,
      item_id   TEXT NOT NULL,
      PRIMARY KEY (player_id, slot)
    ) STRICT
  `;
});

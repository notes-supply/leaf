import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// The Guild Works' road upgrades (`world/roads.ts`): what each member has given each road, by the road's key (its lowest
// edge index in the world): Coins (each gift a Coins entry keyed by the member's own id for it, so a gift sent twice
// moves once), and goods of the road's town, by thing, counted from what they sold to that town's building.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE road_coins (
      road      INTEGER NOT NULL CHECK (road >= 0),
      player_id TEXT    NOT NULL,
      coins     INTEGER NOT NULL CHECK (coins >= 0),
      at        INTEGER NOT NULL,
      PRIMARY KEY (road, player_id)
    ) STRICT, WITHOUT ROWID
  `;
  yield* sql`
    CREATE TABLE road_goods (
      road      INTEGER NOT NULL CHECK (road >= 0),
      player_id TEXT    NOT NULL,
      thing     TEXT    NOT NULL,
      given     INTEGER NOT NULL CHECK (given >= 0),
      at        INTEGER NOT NULL,
      PRIMARY KEY (road, player_id, thing)
    ) STRICT, WITHOUT ROWID
  `;
});

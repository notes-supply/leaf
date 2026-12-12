import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// The Works' founders: members whose yard of before the world was laid again on it (`works_relaid`, migration 66), one
// row a player, from when it was. A founder is one for good: the row is never removed, and no other way makes one. A
// trigger adds each yard laid again in the transaction that lays it, so this table holds when `works_relaid` is dropped
// (its trigger goes with it). `told_at` is when their page said what their gift was (`world/founders.ts`); null till then.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE works_founders (
      player_id TEXT    PRIMARY KEY,
      at        INTEGER NOT NULL,
      told_at   INTEGER
    ) STRICT
  `;
  yield* sql`INSERT INTO works_founders (player_id, at) SELECT player_id, at FROM works_relaid`;
  yield* sql`
    CREATE TRIGGER works_founders_relaid AFTER INSERT ON works_relaid
    BEGIN
      INSERT INTO works_founders (player_id, at) VALUES (NEW.player_id, NEW.at) ON CONFLICT (player_id) DO NOTHING;
    END
  `;
});

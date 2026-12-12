import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// The Works' founders: members whose yard of before the world was laid again on it (`works_relaid`, migration 66), one
// row a player, from when it was. A founder is one for good: the row is never removed, and no other way makes one. A
// trigger adds each yard laid again in the transaction that lays it, so this table holds when `works_relaid` is dropped
// (its trigger goes with it). `told_at` is when their page said what their gift was (`world/founders.ts`); null till then.
// `gift_key` is the Coins entry's key their gift is paid under, theirs at first; a merge carries one already paid
// (`players/merge.ts`), so a founder who links another account is paid once.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE works_founders (
      player_id TEXT    PRIMARY KEY,
      at        INTEGER NOT NULL,
      told_at   INTEGER,
      gift_key  TEXT    NOT NULL
    ) STRICT
  `;
  yield* sql`
    INSERT INTO works_founders (player_id, at, gift_key)
    SELECT player_id, at, 'works:founder:' || player_id FROM works_relaid
  `;
  yield* sql`
    CREATE TRIGGER works_founders_relaid AFTER INSERT ON works_relaid
    BEGIN
      INSERT INTO works_founders (player_id, at, gift_key) VALUES (NEW.player_id, NEW.at, 'works:founder:' || NEW.player_id)
      ON CONFLICT (player_id) DO NOTHING;
    END
  `;
});

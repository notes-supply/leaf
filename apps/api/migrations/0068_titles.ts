import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// A choice belongs to the player. No row wears the first title earned. A row with no id means None.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE title_choices (
      player_id TEXT PRIMARY KEY,
      id        TEXT,
      FOREIGN KEY (player_id, id) REFERENCES awards (player_id, id)
    ) STRICT
  `;
  // Keep the original date even for a founder who has already heard about the gift.
  yield* sql`
    INSERT INTO awards (player_id, id, at)
    SELECT player_id, 'founder', at FROM works_founders
  `;
  yield* sql`
    CREATE TRIGGER founder_award AFTER INSERT ON works_relaid
    BEGIN
      INSERT INTO awards (player_id, id, at) VALUES (NEW.player_id, 'founder', NEW.at)
      ON CONFLICT (player_id, id) DO NOTHING;
    END
  `;
});

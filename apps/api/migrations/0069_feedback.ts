import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// What members tell the people who make Leaf from a page's settings menu (`src/feedback/`): one row a message, never
// changed, read by staff newest first. `page` is where it was sent from, `version` that page's build and `browser` its
// family; the text is kept here and nowhere else (never logged). The index counts one member's lately, for the limits.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE feedback (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      player_id TEXT    NOT NULL,
      text      TEXT    NOT NULL,
      page      TEXT    NOT NULL,
      version   TEXT    NOT NULL,
      browser   TEXT    NOT NULL,
      at        INTEGER NOT NULL
    ) STRICT
  `;
  yield* sql`CREATE INDEX feedback_player ON feedback (player_id, at)`;
});

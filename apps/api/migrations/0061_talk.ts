import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// Talk in the live rooms (`src/talk/`). `talk_lines` holds every line that reached the moderator, and
// those barred or holding a link, by player id, for staff; it is pruned after the `talk` data's
// `keep_days`; a line's number is never given to another (AUTOINCREMENT), since pages report by it.
// `talk_mutes` is one row a player, the last mute: `times` counts strike mutes on the
// UTC day of `at`, which makes the next one longer. `talk_days` counts moderator calls a UTC day
// (`day` is days since 1970), so a restart does not forget what was spent.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE talk_lines (
      n         INTEGER PRIMARY KEY AUTOINCREMENT,
      at        INTEGER NOT NULL,
      player_id TEXT    NOT NULL,
      room      TEXT    NOT NULL,
      text      TEXT    NOT NULL,
      outcome   TEXT    NOT NULL,
      unsafe    REAL,
      label     TEXT
    ) STRICT
  `;
  yield* sql`CREATE INDEX talk_lines_player ON talk_lines (player_id, n)`;
  yield* sql`CREATE INDEX talk_lines_at ON talk_lines (at)`;
  yield* sql`
    CREATE TABLE talk_mutes (
      player_id TEXT    PRIMARY KEY,
      until     INTEGER NOT NULL,
      why       TEXT    NOT NULL,
      by        TEXT,
      at        INTEGER NOT NULL,
      times     INTEGER NOT NULL
    ) STRICT
  `;
  yield* sql`
    CREATE TABLE talk_reports (
      n   INTEGER NOT NULL,
      by  TEXT    NOT NULL,
      at  INTEGER NOT NULL,
      PRIMARY KEY (n, by)
    ) STRICT
  `;
  yield* sql`
    CREATE TABLE talk_days (
      day    INTEGER PRIMARY KEY,
      calls  INTEGER NOT NULL,
      tokens INTEGER NOT NULL
    ) STRICT
  `;
});

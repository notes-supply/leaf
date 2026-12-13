import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// A company and its headquarters survive a yard move. The founder holds the
// first key. A roster entry gives a key only after the invitee joins.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE works_companies (
      id         INTEGER PRIMARY KEY,
      founder    TEXT NOT NULL,
      rev        INTEGER NOT NULL DEFAULT 1 CHECK (rev > 0),
      building   TEXT NOT NULL CHECK (json_valid(building)),
      founded_at INTEGER NOT NULL
    ) STRICT
  `;
  yield* sql`CREATE INDEX works_companies_founder ON works_companies (founder)`;
  yield* sql`
    CREATE TABLE works_roster (
      company   INTEGER NOT NULL REFERENCES works_companies(id),
      player_id TEXT NOT NULL,
      joined    INTEGER NOT NULL CHECK (joined IN (0, 1)),
      PRIMARY KEY (company, player_id)
    ) STRICT, WITHOUT ROWID
  `;
  yield* sql`CREATE INDEX works_roster_member ON works_roster (player_id, company)`;
});

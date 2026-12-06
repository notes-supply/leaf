import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// The country's sites taken (`docs/COUNTRY.md` 8): each a site of the plan by its id, whose it is,
// as what (a home; outposts and estates later), its town, its box and gate in tiles (a claim keeps
// its own box, so it outlives any plan: section 3, decision 4), the land record its yard stands on,
// and when it was taken. A site has one owner (the primary key), and a player one home. Empty until
// the country opens.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE world_claims (
      site      INTEGER PRIMARY KEY,
      player_id TEXT    NOT NULL,
      kind      TEXT    NOT NULL CHECK (kind IN ('home', 'outpost', 'estate')),
      town      INTEGER NOT NULL,
      x         INTEGER NOT NULL,
      y         INTEGER NOT NULL,
      w         INTEGER NOT NULL,
      h         INTEGER NOT NULL,
      gate_x    INTEGER NOT NULL,
      gate_y    INTEGER NOT NULL,
      land_id   TEXT    NOT NULL REFERENCES works_lands (id),
      taken_at  INTEGER NOT NULL
    ) STRICT
  `;
  yield* sql`CREATE UNIQUE INDEX world_claims_home ON world_claims (player_id) WHERE kind = 'home'`;
  yield* sql`CREATE INDEX world_claims_town ON world_claims (town)`;
});

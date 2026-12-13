import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// Where each yard has stood (`WorldClaims.hold`): a home site it moved away from, and the box it kept there as it left
// (`builtOf`'s kept tiles, across and down). A home a yard stood on takes it back with a box no larger, whatever room the
// land maker asks of a yard coming new (13-12, the lead): its having stood there is the proof it fits. One row a player
// and site, the box it last left with.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE world_stood (
      player_id TEXT    NOT NULL,
      site      INTEGER NOT NULL,
      w         INTEGER NOT NULL CHECK (w > 0),
      h         INTEGER NOT NULL CHECK (h > 0),
      at        INTEGER NOT NULL,
      PRIMARY KEY (player_id, site)
    ) STRICT
  `;
});

import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// The Leaf role in the guild's Discord (`discord/roles.ts`), one row a Discord account: whether its
// person wants the role (null: never said, which is yes for a Leaf player), what Leaf last made true
// in Discord (null: nothing yet), and when Discord last said the account is not in the server.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE leaf_roles (
      discord_id TEXT PRIMARY KEY,
      wants INTEGER CHECK (wants IN (0, 1)),
      chosen_at INTEGER,
      given INTEGER CHECK (given IN (0, 1)),
      given_at INTEGER,
      absent_at INTEGER
    ) STRICT
  `;
});

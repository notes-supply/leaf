import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// Each home site's natural land (`docs/COUNTRY.md` 8, a site's land whoever holds it): the land its rule
// makes for it with no yard, kept in `works_lands` by its id. `mark` names the plan and the rule it was
// made under: a site's row stands while they do, and one made under another is made again.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE country_natural_lands (
      site INTEGER NOT NULL,
      mark TEXT NOT NULL,
      town INTEGER NOT NULL,
      land_id TEXT NOT NULL,
      PRIMARY KEY (site, mark)
    )
  `;
});

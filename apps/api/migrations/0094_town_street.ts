import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// A street used to earn a mark per ten goods and nine per fill. Freeze only what
// already bought marks. The partial load stays in the normal delivery count.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE town_street_start (
      town INTEGER PRIMARY KEY,
      goods INTEGER NOT NULL,
      marks INTEGER NOT NULL
    ) STRICT
  `;
  yield* sql`
    INSERT INTO town_street_start (town, goods, marks)
    SELECT town, sum(goods) / 10 * 10, sum(goods) / 10 + 9 * sum(filled)
    FROM (
      SELECT town, sold AS goods, 0 AS filled FROM town_built
      UNION ALL SELECT town, counted, 0 FROM town_gifts
      UNION ALL SELECT town, 0, 1 FROM town_orders WHERE filled_at IS NOT NULL
    ) GROUP BY town
  `;
});

import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// Road upgrades (leaf#924, never opened to members) are retired (13-12, the towns lead): their two tables go. Counted in
// production first by a gate dry run (`./leaf gate --dry road-works`, 13-12): 0 rows in each.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`DROP TABLE road_coins`;
  yield* sql`DROP TABLE road_goods`;
});

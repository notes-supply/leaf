import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// Orders are sized by what the active yards make from here on (`F.drawOrder`): `sized` is 1 for an order drawn so, 0 for
// one drawn by its worth before. A town's next order, shown but not yet open, drawn before and with nothing given, is
// drawn again by the new rule as Leaf next tells the orders (`world/orders.ts`, `ensure`), keeping its number.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE town_orders ADD COLUMN sized INTEGER NOT NULL DEFAULT 0 CHECK (sized IN (0, 1))`;
});

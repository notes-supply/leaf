import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// A separate receipt from the order's share (paid) and any goods still on the road after it filled (late).
// Existing open contributions settle at their next keep, or when the guild finishes the order.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE town_gifts ADD COLUMN cart_pay INTEGER NOT NULL DEFAULT 0 CHECK (cart_pay >= 0)`;
});

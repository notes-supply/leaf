import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// The towns' orders (`world/orders.ts`): each town of the world (by its place in the world's towns) has one order open
// and the next shown in advance, numbered from 1. An order wants a mix of goods (JSON, by the thing's name) and pays
// `pay` Coins among the members who gave, by their share, when it fills (`filled_at`); it takes `givers` members, each
// giving no more than that share of each good. Each member's gifts to an order,
// as their yard's postcard last said them: what they gave (JSON), how much of it counts (each good no more than the most
// one member may give), the Coins they were paid when it filled, and the late gifts' count that was paid at the depot's
// worth after. An order is never removed; a filled one is never filled again.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE town_orders (
      town      INTEGER NOT NULL CHECK (town >= 0),
      n         INTEGER NOT NULL CHECK (n >= 1),
      want      TEXT    NOT NULL,
      pay       INTEGER NOT NULL CHECK (pay >= 0),
      givers    INTEGER NOT NULL CHECK (givers >= 1),
      posted_at INTEGER NOT NULL,
      filled_at INTEGER,
      PRIMARY KEY (town, n)
    ) STRICT, WITHOUT ROWID
  `;
  yield* sql`
    CREATE TABLE town_gifts (
      town      INTEGER NOT NULL,
      n         INTEGER NOT NULL,
      player_id TEXT    NOT NULL,
      given     TEXT    NOT NULL,
      counted   INTEGER NOT NULL CHECK (counted >= 0),
      paid      INTEGER,
      late      INTEGER NOT NULL DEFAULT 0,
      at        INTEGER NOT NULL,
      PRIMARY KEY (town, n, player_id),
      FOREIGN KEY (town, n) REFERENCES town_orders (town, n)
    ) STRICT, WITHOUT ROWID
  `;
  yield* sql`
    CREATE TRIGGER town_orders_never_gone BEFORE DELETE ON town_orders
    BEGIN SELECT RAISE(ABORT, 'a town order is never removed'); END
  `;
  yield* sql`
    CREATE TRIGGER town_orders_filled_once BEFORE UPDATE OF filled_at ON town_orders
    WHEN OLD.filled_at IS NOT NULL
    BEGIN SELECT RAISE(ABORT, 'a filled town order is never filled again'); END
  `;
});

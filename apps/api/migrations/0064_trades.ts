import { Effect } from "effect";
import { SqlClient } from "effect/sql";

// Critters trades (`src/trade/`). `trade_offers` is every offer made, never changed but for how it ended: `key` is
// the maker's own id for it, so a retried make names the same offer; `gives` and `takes` are what it names, as JSON,
// with what each critter showed when it was made; one waiting past `until` has run out. `trades` is every trade
// finished, kept for good, one an offer; `trade_moves` is what moved in it, a row a thing, a critter by who it is for
// good (who caught it, and their number for it then), so one critter's trades can be followed.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE trade_offers (
      id       INTEGER PRIMARY KEY AUTOINCREMENT,
      maker    TEXT    NOT NULL,
      key      TEXT    NOT NULL,
      taker    TEXT    NOT NULL CHECK (taker <> maker),
      gives    TEXT    NOT NULL,
      takes    TEXT    NOT NULL,
      made_at  INTEGER NOT NULL,
      until    INTEGER NOT NULL,
      status   TEXT    NOT NULL CHECK (status IN ('waiting', 'traded', 'declined', 'withdrawn', 'void')),
      why      TEXT,
      by       TEXT    CHECK (by IN ('maker', 'taker')),
      ended_at INTEGER,
      UNIQUE (maker, key),
      CHECK ((status = 'void') = (why IS NOT NULL AND by IS NOT NULL)),
      CHECK ((status = 'waiting') = (ended_at IS NULL))
    ) STRICT
  `;
  yield* sql`CREATE INDEX trade_offers_maker ON trade_offers (maker, status, until)`;
  yield* sql`CREATE INDEX trade_offers_taker ON trade_offers (taker, status, until)`;
  yield* sql`
    CREATE TABLE trades (
      offer INTEGER PRIMARY KEY REFERENCES trade_offers (id),
      maker TEXT    NOT NULL,
      taker TEXT    NOT NULL,
      at    INTEGER NOT NULL
    ) STRICT
  `;
  yield* sql`CREATE INDEX trades_maker ON trades (maker, at)`;
  yield* sql`CREATE INDEX trades_taker ON trades (taker, at)`;
  yield* sql`
    CREATE TABLE trade_moves (
      offer     INTEGER NOT NULL REFERENCES trades (offer),
      seq       INTEGER NOT NULL,
      giver     TEXT    NOT NULL CHECK (giver IN ('maker', 'taker')),
      thing     TEXT    NOT NULL CHECK (thing IN ('critter', 'glass', 'amber', 'sap', 'honey')),
      count     INTEGER NOT NULL CHECK (count >= 1),
      caught_by TEXT,
      caught_n  INTEGER,
      species   TEXT,
      moonlit   INTEGER CHECK (moonlit IN (0, 1)),
      xp        INTEGER,
      was_n     INTEGER,
      now_n     INTEGER,
      PRIMARY KEY (offer, seq),
      CHECK (
        (thing = 'critter') = (count = 1 AND caught_by IS NOT NULL AND caught_n IS NOT NULL AND species IS NOT NULL
          AND moonlit IS NOT NULL AND xp IS NOT NULL AND was_n IS NOT NULL AND now_n IS NOT NULL)
      )
    ) STRICT
  `;
  yield* sql`CREATE INDEX trade_moves_critter ON trade_moves (caught_by, caught_n) WHERE thing = 'critter'`;
});

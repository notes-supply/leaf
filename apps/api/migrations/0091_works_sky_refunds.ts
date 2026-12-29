import { Clock, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { Coins } from "../src/play/coins.ts";
import { PlayerUuid } from "../src/wire.ts";

// Before the writer opens, return each paid flight once. The migration transaction covers the Coins,
// the shared launch log and the receipt. Keep the choices and pin, even after the receipt is closed.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const coins = yield* Coins;
  const now = yield* Clock.currentTimeMillis;
  yield* sql`
    CREATE TABLE works_sky_refunds (
      entry     TEXT    PRIMARY KEY REFERENCES coin_entries (key),
      player_id TEXT    NOT NULL,
      launches  INTEGER NOT NULL CHECK (launches > 0),
      told_at   INTEGER
    ) STRICT
  `;
  // A flight could only append a letter together with its charge. The dry run reconciles these with
  // the ledger, including debits made before a member linked accounts.
  const yards = yield* SqlSchema.findAll({
    Request: Schema.Void,
    Result: Schema.Struct({ player: PlayerUuid, flights: Schema.Int }),
    execute: () => sql`
      SELECT player_id AS player, length(json_extract(state, '$.sky.flights')) AS flights
      FROM play_state WHERE game = 'works' AND json_valid(state) AND length(json_extract(state, '$.sky.flights')) > 0
    `,
  })();
  for (const { player, flights } of yards) {
    let amount = 0;
    let launches = 0;
    for (let i = 0; i < flights; i++) {
      const lot = i % 3;
      amount += (lot === 0 ? 1_000_000 : lot === 1 ? 4_000_000 : 15_000_000) * Math.min(1 + Math.floor(i / 3), 10);
      launches += lot === 0 ? 1 : lot === 1 ? 5 : 12;
    }
    const key = `works:sky-refund:${player}`;
    yield* coins.post(player, { amount, reason: "Sky Islands refund", game: "works", key, free: true }, now);
    yield* sql`INSERT INTO works_sky_refunds (entry, player_id, launches) VALUES (${key}, ${player}, ${launches})`;
    // Only the general launches spent on these flights come back. Crates and specialist logs stay put.
    yield* sql`
      UPDATE play_state SET rev = rev + 1,
        state = json_set(state, '$.launches.spent.any', json_extract(state, '$.launches.spent.any') - ${launches})
      WHERE player_id = ${player} AND game = 'works'
    `;
  }
}).pipe(Effect.provide(Coins.layer));

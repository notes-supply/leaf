import { Clock, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { Coins } from "../src/play/coins.ts";
import { PlayerUuid } from "../src/wire.ts";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const coins = yield* Coins;
  const now = yield* Clock.currentTimeMillis;
  const refunds = yield* SqlSchema.findAll({
    Request: Schema.Void,
    Result: Schema.Struct({ player: PlayerUuid, earned: Schema.Natural, used: Schema.Natural }),
    execute: () => sql`
      SELECT player_id AS player, json_extract(state, '$.townHelp.earned') AS earned,
             json_extract(state, '$.townHelp.used') AS used
      FROM play_state WHERE game = 'works' AND json_valid(state) AND earned > used
    `,
  })();
  for (const { player, earned, used } of refunds) {
    const key = `works:town-help:${player}`;
    const amount = Math.ceil((earned - used) / 10);
    yield* coins.post(player, { amount, reason: "Unused town help in the Works", game: "works", key, free: true }, now);
  }
}).pipe(Effect.provide(Coins.layer));

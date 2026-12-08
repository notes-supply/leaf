import type { GameId, PlayerId, Postcard } from "@sequoia-leaf/core";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { Coins } from "../src/play/coins.ts";

export const keepStaged = (
  playerId: PlayerId,
  game: GameId,
  text: string,
  postcard: Postcard | undefined,
  now: number,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const coins = yield* Coins;
    yield* sql.withTransaction(
      Effect.gen(function* () {
        yield* coins.open(playerId, now);
        yield* sql`
          INSERT INTO play_state (player_id, game, rev, state, updated_at) VALUES (${playerId}, ${game}, 1, ${text}, ${now})
          ON CONFLICT (player_id, game) DO UPDATE SET rev = rev + 1, state = excluded.state, updated_at = excluded.updated_at
        `;
        if (postcard === undefined) return;
        yield* sql`
          INSERT INTO play_postcards (player_id, game, rev, postcard)
          SELECT player_id, game, rev, ${JSON.stringify(postcard)} FROM play_state WHERE player_id = ${playerId} AND game = ${game}
          ON CONFLICT (player_id, game) DO UPDATE SET rev = excluded.rev, postcard = excluded.postcard
        `;
      }),
    );
  });

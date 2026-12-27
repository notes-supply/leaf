import { DAY_MS, type PlayerId } from "@sequoia-leaf/core";
import { Effect, Schema } from "effect";
import type { SqlClient } from "effect/sql";

import { PlayerUuid } from "../wire.ts";

export const KNOWN_FROM_PRESENCE_MS = DAY_MS;

export const UNASKED_KEPT_MS = 30 * DAY_MS;

const Known = Schema.Struct({ playerId: PlayerUuid });

export const knownAmong = (
  sql: SqlClient.SqlClient,
  playerIds: readonly PlayerId[],
  now: number,
): Effect.Effect<ReadonlySet<PlayerId>> =>
  playerIds.length === 0
    ? Effect.succeed(new Set())
    : sql`
        SELECT player_id AS playerId FROM accounts WHERE ${sql.in("player_id", playerIds)}
        UNION
        SELECT player_id AS playerId FROM visits
        WHERE ${sql.in("player_id", playerIds)} AND heard_at > ${now - KNOWN_FROM_PRESENCE_MS}
        UNION
        SELECT player_id AS playerId FROM standings WHERE ${sql.in("player_id", playerIds)}
        UNION
        SELECT player_id AS playerId FROM banner_people WHERE ${sql.in("player_id", playerIds)}
        UNION
        SELECT player_id AS playerId FROM banner_called WHERE ${sql.in("player_id", playerIds)}
        UNION
        SELECT player_id AS playerId FROM figure_people WHERE ${sql.in("player_id", playerIds)}
      `.pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(Schema.Array(Known))),
        Effect.map((rows) => new Set(rows.map((row) => row.playerId))),
        Effect.orDie,
      );

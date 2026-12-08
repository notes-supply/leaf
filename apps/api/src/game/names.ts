import { DAY_MS, type PlayerId } from "@sequoia-leaf/core";
import { Cache, Clock, Context, Duration, Effect, Layer, Option, Schema } from "effect";
import { SqlClient } from "effect/sql";

import { Logins } from "../players/logins.ts";
import { knownAmong, UNASKED_KEPT_MS } from "./known.ts";
import { Mojang } from "./mojang.ts";

const CONCURRENT_LOOKUPS = 4;
const ASKED_FOR = Duration.minutes(1);
const ASKED_AT_STEP_MS = DAY_MS;

const Named = Schema.Struct({ playerId: Schema.String, username: Schema.String, askedAt: Schema.Int });

export class PlayerNames extends Context.Service<
  PlayerNames,
  {
    readonly remember: (playerId: PlayerId, username: string, now: number) => Effect.Effect<void>;
    readonly of: (playerIds: readonly PlayerId[]) => Effect.Effect<ReadonlyMap<string, string>>;
  }
>()("leaf/PlayerNames") {
  static readonly layer = Layer.effect(
    PlayerNames,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const mojang = yield* Mojang;
      const logins = yield* Logins;
      const remember = (playerId: PlayerId, username: string, now: number) =>
        Effect.gen(function* () {
          const written = yield* sql`
            INSERT INTO player_names (player_id, username, updated_at, asked_at)
            VALUES (${playerId}, ${username}, ${now}, ${now})
            ON CONFLICT (player_id) DO UPDATE
            SET username = excluded.username, updated_at = excluded.updated_at, asked_at = excluded.asked_at
            WHERE username IS NOT excluded.username
            RETURNING player_id
          `;
          if (written.length > 0) {
            yield* sql`DELETE FROM player_names WHERE asked_at < ${now - UNASKED_KEPT_MS}`;
          }
        }).pipe(Effect.orDie);
      const asked = yield* Cache.makeWith(
        (playerId: PlayerId) =>
          logins.minecraftOf([playerId]).pipe(
            Effect.flatMap((accounts) => {
              const account = accounts.get(playerId);
              return account === undefined ? Effect.succeedNone : mojang.profile(account);
            }),
            Effect.tap((profile) =>
              Option.match(profile, {
                onNone: () => Effect.void,
                onSome: ({ name }) => Effect.flatMap(Clock.currentTimeMillis, (now) => remember(playerId, name, now)),
              }),
            ),
            Effect.map(Option.map(({ name }) => name)),
            Effect.catchTag("MojangError", (error) =>
              Effect.logWarning("Could not ask Mojang for a player's name", error).pipe(Effect.as(Option.none())),
            ),
          ),
        { capacity: 1000, timeToLive: () => ASKED_FOR },
      );
      return PlayerNames.of({
        remember,
        of: (playerIds) =>
          Effect.gen(function* () {
            const wanted = [...new Set(playerIds)];
            if (wanted.length === 0) {
              return new Map();
            }
            const now = yield* Clock.currentTimeMillis;
            const kept = yield* sql`
              SELECT player_id AS playerId, username, asked_at AS askedAt FROM player_names
              WHERE ${sql.in("player_id", wanted)}
            `.pipe(Effect.flatMap(Schema.decodeUnknownEffect(Schema.Array(Named))), Effect.orDie);
            const stale = kept
              .filter(({ askedAt }) => now - askedAt >= ASKED_AT_STEP_MS)
              .map(({ playerId }) => playerId);
            if (stale.length > 0) {
              yield* sql`UPDATE player_names SET asked_at = ${now} WHERE ${sql.in("player_id", stale)}`.pipe(
                Effect.orDie,
              );
            }
            const names = new Map(kept.map(({ playerId, username }) => [playerId, username]));
            const known = yield* knownAmong(
              sql,
              wanted.filter((playerId) => !names.has(playerId)),
              now,
            );
            const looked = yield* Effect.forEach(
              [...known],
              (playerId) => Cache.get(asked, playerId).pipe(Effect.map((name) => [playerId, name] as const)),
              { concurrency: CONCURRENT_LOOKUPS },
            );
            for (const [playerId, name] of looked) {
              if (Option.isSome(name)) {
                names.set(playerId, name.value);
              }
            }
            return names;
          }),
      });
    }),
  );
}

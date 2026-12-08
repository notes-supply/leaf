import { DAY_MS, LOGGED, type Logged, type PlayerId, talliedFrom, utcDay } from "@sequoia-leaf/core";
import { readFight } from "@sequoia-leaf/raid/fought.ts";
import { Effect, Schema } from "effect";
import { type SqlClient, SqlSchema } from "effect/sql";

import { tally } from "../tally/store.ts";
import { GAMES } from "./games.ts";

export const LOGGED_A_DAY = 1000;
export const ACTIVITY_KEPT_MS = 180 * DAY_MS;
export const FIGHTS_KEPT_MS = 365 * DAY_MS;

export function loggingIn(sql: SqlClient.SqlClient) {
  const today = SqlSchema.findAll({
    Request: Schema.Struct({
      table: Schema.Literals(["activity", "raid_fights"]),
      playerId: Schema.String,
      since: Schema.Int,
    }),
    Result: Schema.Struct({ n: Schema.Int }),
    execute: ({ table, playerId, since }) =>
      sql`SELECT count(*) AS n FROM ${sql(table)} WHERE at >= ${since} AND player_id = ${playerId}`,
  });
  const taken = (table: "activity" | "raid_fights", playerId: PlayerId, logged: readonly Logged[], now: number) =>
    logged.length === 0
      ? Effect.succeed([])
      : Effect.map(today({ table, playerId, since: utcDay(now) * DAY_MS }), ([day]) =>
          logged.slice(0, Math.max(0, LOGGED_A_DAY - (day?.n ?? 0))),
        );
  const fought = (playerId: PlayerId, one: Logged, now: number) => {
    const fight = readFight(one.data);
    if (fight === null)
      return Effect.annotateLogs(Effect.logWarning("A raid fight Leaf does not keep"), { player: playerId });
    const { party, against, setup, ...record } = fight;
    const rules = GAMES.raid.rules;
    const sides = {
      party: JSON.stringify(party),
      against: against && JSON.stringify(against),
      setup: setup && JSON.stringify(setup),
    };
    return sql`INSERT INTO raid_fights ${sql.insert({ playerId, at: now, rules, ...record, ...sides })}`;
  };
  return {
    log: (playerId: PlayerId, game: string, logged: readonly Logged[], now: number): Effect.Effect<void> =>
      Effect.gen(function* () {
        const fights = logged.filter((one) => one.kind === LOGGED.raidFight);
        const done = logged.filter((one) => one.kind !== LOGGED.raidFight);
        for (const one of yield* taken("activity", playerId, done, now)) {
          yield* sql`
            INSERT INTO activity (player_id, at, game, kind, data)
            VALUES (${playerId}, ${now}, ${game}, ${one.kind}, ${JSON.stringify(one.data)})
          `;
        }
        if (done.length > 0) yield* sql`DELETE FROM activity WHERE game = ${game} AND at < ${now - ACTIVITY_KEPT_MS}`;
        for (const one of yield* taken("raid_fights", playerId, fights, now)) yield* fought(playerId, one, now);
        if (fights.length > 0) yield* sql`DELETE FROM raid_fights WHERE at < ${now - FIGHTS_KEPT_MS}`;
        for (const stat of talliedFrom(logged)) yield* tally(sql, playerId, stat, 1, now);
      }).pipe(Effect.orDie),
  };
}

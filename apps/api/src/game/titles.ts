import { canWearTitle, type EarnedTitle, type PlayerId, type PlayerName, TITLES, wornTitle } from "@sequoia-leaf/core";
import { Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { PlayerUuid } from "../wire.ts";
import { PlayerNames } from "./names.ts";

const ids = TITLES.map((a) => a.id);
const Held = Schema.Struct({
  player: PlayerUuid,
  id: Schema.Literals(ids),
  at: Schema.Int,
  chosen: Schema.BooleanFromBit,
  choice: Schema.NullOr(Schema.String),
});

interface Titles {
  readonly held: EarnedTitle[];
  readonly choice?: string | null;
}

/** One read for the whole list, including players whose names Leaf has yet to learn. */
const titlesOf = (sql: SqlClient.SqlClient, players: readonly PlayerId[]) =>
  Effect.gen(function* () {
    const all = new Map<PlayerId, Titles>();
    if (players.length === 0) return all;
    const rows = yield* SqlSchema.findAll({
      Request: Schema.Void,
      Result: Held,
      execute: () => sql`
        SELECT a.player_id AS player, a.id, a.at, c.player_id IS NOT NULL AS chosen, c.id AS choice
        FROM awards a LEFT JOIN title_choices c ON c.player_id = a.player_id
        WHERE a.player_id IN ${sql.in(players)} AND a.id IN ${sql.in(ids)}
        ORDER BY a.at, a.id
      `,
    })(undefined);
    for (const { player, id, at, chosen, choice } of rows) {
      const titles: Titles = all.get(player) ?? { held: [], ...(chosen ? { choice } : {}) };
      titles.held.push({ id, at });
      all.set(player, titles);
    }
    return all;
  }).pipe(Effect.orDie);

/** Names to show. The title carries the date of the award, even when put back on much later. */
export const namesShown = Effect.fnUntraced(function* (players: readonly PlayerId[]) {
  const names = yield* (yield* PlayerNames).of(players);
  const titles = yield* titlesOf(yield* SqlClient.SqlClient, players);
  return (player: PlayerId): PlayerName => {
    const own = titles.get(player);
    const title = own && wornTitle(own.held, own.choice);
    return { name: names.get(player) ?? null, ...(title && { title }) };
  };
});

export const myTitles = Effect.fnUntraced(function* (player: PlayerId) {
  const { held, choice } = (yield* titlesOf(yield* SqlClient.SqlClient, [player])).get(player) ?? { held: [] };
  return { held: held.map((t) => t.id), worn: wornTitle(held, choice)?.id ?? null };
});

/** A choice can name only a title the player holds. None before the first win leaves its default alone. */
export const chooseTitle = Effect.fnUntraced(function* (player: PlayerId, id: string | null) {
  const sql = yield* SqlClient.SqlClient;
  return yield* sql.withTransaction(
    Effect.gen(function* () {
      const { held, worn } = yield* myTitles(player);
      if (!canWearTitle(held, id)) return null;
      if (held.length > 0)
        yield* sql`
          INSERT INTO title_choices (player_id, id) VALUES (${player}, ${id})
          ON CONFLICT (player_id) DO UPDATE SET id = excluded.id
        `;
      return { held, worn: id, changed: worn !== id };
    }),
  );
}, Effect.orDie);

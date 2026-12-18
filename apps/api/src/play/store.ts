import {
  DAY_MS,
  type GameId,
  gameId,
  type Logged,
  NO_POSTCARDS,
  type Placed,
  type PlayerId,
  type Postcard,
  readPostcard,
  type Standing,
  titleOf,
  utcDay,
} from "@sequoia-leaf/core";
import { Context, Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { Events } from "../events/store.ts";
import { PlayerUuid } from "../wire.ts";
import type { Estate } from "../world/estate.ts";
import { type Bodies, type Given, POSTING } from "./games.ts";
import { loggingIn } from "./logs.ts";

export const ANSWERS_KEPT = 256;
export const BOARD_MOST = 20;

const Stored = Schema.Struct({
  rev: Schema.Int,
  state: Schema.String,
  updatedAt: Schema.Int,
  guest: Schema.BooleanFromBit,
  born: Schema.Int,
  dueAt: Schema.NullOr(Schema.Int),
  postcard: Schema.NullOr(Schema.String),
  // How many times the state has been set on a land from outside its game's commands (a home taken or moved; a merge
  // counts one past both yards'), 0 for none (`play_state.placed`, migration 58): what a page names with batches (`on`).
  placed: Schema.Int,
});
export type Stored = typeof Stored.Type;

const StoredAt = Schema.Struct({
  rev: Stored.fields.rev,
  dueAt: Stored.fields.dueAt,
  postcard: Stored.fields.postcard,
});
export type StoredAt = typeof StoredAt.Type;

const Answered = Schema.Struct({ result: Schema.String });
const Watched = Schema.Struct({ playerId: PlayerUuid, askedAt: Schema.Int });
type Watched = typeof Watched.Type;

const readJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown));
const keptPostcard = (text: string): Option.Option<Postcard> =>
  Option.flatMap(readJson(text), (raw) => Option.fromNullOr(readPostcard(raw)));

const Activity = Schema.Struct({
  id: Schema.Int,
  playerId: Schema.String,
  at: Schema.Int,
  game: Schema.String,
  kind: Schema.String,
  data: Schema.String,
});
export type ActivityRow = typeof Activity.Type;

export const Own = Schema.Struct({
  place: Schema.Int,
  score: Schema.Int,
  also: Schema.fromJsonString(Schema.Record(Schema.String, Schema.Number)),
});
const Stood = Schema.Struct({ ...Own.fields, playerId: PlayerUuid, guest: Schema.BooleanFromBit });

export interface Board {
  readonly top: readonly (Placed & { readonly playerId: PlayerId; readonly guest: boolean })[];
  readonly you: Option.Option<Placed>;
}

export const Door = Schema.Struct({
  game: Schema.String,
  rev: Schema.Int,
  kept: Schema.NullOr(Schema.Int),
  postcard: Schema.NullOr(Schema.String),
  dueAt: Schema.NullOr(Schema.Int),
});

// A state of a game that writes postcards (`POSTING`) whose postcard is missing, of another `rev` or does not read shows none, and is given back as stale unless it is due by `now` already.
function doorsOf(rows: readonly (typeof Door.Type)[], now: number) {
  const shown: Partial<Record<GameId, Postcard>> = {};
  const stale: (typeof Door.Type)[] = [];
  for (const row of rows) {
    const game = gameId(row.game);
    if (game === undefined || !POSTING.includes(game)) continue;
    const card = row.kept === row.rev && row.postcard !== null ? keptPostcard(row.postcard) : Option.none();
    if (Option.isSome(card)) shown[game] = card.value;
    else if ((row.kept !== row.rev || row.postcard !== null) && (row.dueAt === null || row.dueAt > now))
      stale.push(row);
  }
  return { shown, stale };
}

// Makes a player's state due at `now`, for Leaf's sweep to write its postcard again, only if it and its postcard are still as the town `seen` them (stale) and it is not due by then already: one the sweep or its own page put right meanwhile, at the same `rev` or another, is left be.
export const dueAgain = (sql: SqlClient.SqlClient, playerId: PlayerId, seen: typeof Door.Type, now: number) => {
  const kept = (column: "rev" | "postcard") =>
    sql`(SELECT p.${sql(column)} FROM play_postcards AS p WHERE p.player_id = s.player_id AND p.game = s.game)`;
  return sql`
    UPDATE play_state AS s SET due_at = ${now}
    WHERE player_id = ${playerId} AND game = ${seen.game} AND rev = ${seen.rev} AND (due_at IS NULL OR due_at > ${now})
      AND ${kept("rev")} IS ${seen.kept} AND ${kept("postcard")} IS ${seen.postcard}
  `;
};

// What a player has won for good (`awards`) is never taken away.
function givenIn(sql: SqlClient.SqlClient, events: Events["Service"]) {
  const awards = SqlSchema.findAll({
    Request: Schema.String,
    Result: Schema.Struct({ id: Schema.String }),
    execute: (playerId) => sql`SELECT id FROM awards WHERE player_id = ${playerId} ORDER BY at, id`,
  });
  const doors = SqlSchema.findAll({
    Request: Schema.String,
    Result: Door,
    execute: (playerId) => sql`
      SELECT s.game, s.rev, p.rev AS kept, p.postcard, s.due_at AS dueAt FROM play_state AS s
      LEFT JOIN play_postcards AS p USING (player_id, game) WHERE player_id = ${playerId}
    `,
  });
  return {
    given: (playerId: PlayerId, withPostcards: boolean, now: number): Effect.Effect<Given> =>
      Effect.gen(function* () {
        const won = (yield* awards(playerId)).map((row) => row.id);
        if (!withPostcards) return { awards: won, postcards: NO_POSTCARDS };
        const { shown, stale } = doorsOf(yield* doors(playerId), now);
        for (const seen of stale) yield* dueAgain(sql, playerId, seen, now);
        return { awards: won, postcards: shown };
      }).pipe(Effect.orDie),
    award: (playerId: PlayerId, ids: readonly string[], now: number): Effect.Effect<void> =>
      Effect.forEach(
        ids,
        (id) =>
          Effect.gen(function* () {
            const rows = yield* sql`
              INSERT INTO awards (player_id, id, at) VALUES (${playerId}, ${id}, ${now})
              ON CONFLICT DO NOTHING RETURNING id
            `;
            const title = titleOf(id);
            if (rows.length && title)
              yield* events.insert(playerId, { type: "accolade_earned", data: { id: title.id } }, now);
          }),
        { discard: true },
      ).pipe(Effect.orDie),
    post: (playerId: PlayerId, game: GameId, rev: number, postcard: string | null, dueAt: number | null) =>
      postcard === null
        ? Effect.void
        : Effect.all(
            [
              sql`
                INSERT INTO play_postcards (player_id, game, rev, postcard) VALUES (${playerId}, ${game}, ${rev}, ${postcard})
                ON CONFLICT (player_id, game) DO UPDATE SET rev = excluded.rev, postcard = excluded.postcard
              `,
              sql`UPDATE play_state SET due_at = ${dueAt} WHERE player_id = ${playerId} AND game = ${game} AND due_at IS NOT ${dueAt}`,
            ],
            { discard: true },
          ).pipe(Effect.orDie),
  };
}

const Unstood = Schema.Struct({ playerId: PlayerUuid, game: Schema.String, rev: Schema.Int, state: Schema.String });
export type Unstood = typeof Unstood.Type;

function standingsIn(sql: SqlClient.SqlClient) {
  const unstood = SqlSchema.findAll({
    Request: Schema.Int,
    Result: Unstood,
    execute: (most) => sql`
      SELECT player_id AS playerId, game, rev, state FROM play_state WHERE stood IS NOT rev ORDER BY updated_at LIMIT ${most}
    `,
  });
  const correct = (playerId: PlayerId, game: string, rev: number, standing: Standing) => {
    const counts = standing.counts ?? [];
    const won =
      counts.length === 0
        ? sql`NULL`
        : sql`(
            SELECT CASE WHEN count(*) = ${counts.length} THEN max(awards.at) END FROM awards
            WHERE awards.player_id = s.player_id AND awards.id IN ${sql.in(counts)} AND awards.at >= s.born
          )`;
    return sql`
      UPDATE standings SET score = ${standing.score}, also = ${JSON.stringify(standing.also)}, guest = s.guest,
        updated_at = min(standings.updated_at, coalesce(${won}, standings.updated_at))
      FROM play_state AS s
      WHERE standings.player_id = ${playerId} AND standings.game = ${game}
        AND s.player_id = standings.player_id AND s.game = standings.game AND s.rev = ${rev} AND s.stood IS NOT s.rev
    `;
  };
  return {
    stand: (
      playerId: PlayerId,
      game: string,
      rev: number | null,
      before: Standing | null,
      standing: Standing | null,
      guest: boolean,
      now: number,
    ): Effect.Effect<void> =>
      standing === null
        ? Effect.void
        : Effect.all(
            [
              rev === null || before === null ? Effect.void : correct(playerId, game, rev, before),
              sql`
                INSERT INTO standings (player_id, game, score, also, guest, updated_at)
                VALUES (${playerId}, ${game}, ${standing.score}, ${JSON.stringify(standing.also)}, ${guest ? 1 : 0}, ${now})
                ON CONFLICT (player_id, game) DO UPDATE SET
                  score = excluded.score, also = excluded.also, guest = excluded.guest,
                  updated_at = CASE WHEN score = excluded.score THEN updated_at ELSE excluded.updated_at END
              `,
            ],
            { discard: true },
          ).pipe(Effect.orDie),
    unstood: (most: number) => unstood(most).pipe(Effect.orDie),
    restand: (playerId: PlayerId, game: string, rev: number, standing: Standing | null): Effect.Effect<void> =>
      sql
        .withTransaction(
          Effect.all(
            [
              standing === null ? Effect.void : correct(playerId, game, rev, standing),
              sql`
                UPDATE play_state SET stood = rev
                WHERE player_id = ${playerId} AND game = ${game} AND rev = ${rev} AND stood IS NOT rev
              `,
            ],
            { discard: true },
          ),
        )
        .pipe(Effect.orDie),
  };
}

export class PlayStore extends Context.Service<
  PlayStore,
  {
    readonly read: (playerId: PlayerId, game: string) => Effect.Effect<Option.Option<Stored>>;
    readonly storedAt: (playerId: PlayerId, game: string) => Effect.Effect<Option.Option<StoredAt>>;
    readonly handOver: (watched: readonly Watched[]) => Effect.Effect<void>;
    readonly resume: Effect.Effect<readonly Watched[]>;
    readonly due: (game: string, now: number) => Effect.Effect<readonly PlayerId[]>;
    readonly firstDue: Effect.Effect<ReadonlyMap<string, number>>;
    readonly rest: (playerId: PlayerId, game: string, rev: number, reads: boolean) => Effect.Effect<void>;
    readonly create: (
      playerId: PlayerId,
      game: string,
      state: string,
      guest: boolean,
      now: number,
      dueAt: number | null,
      estate?: Estate,
    ) => Effect.Effect<boolean>;
    readonly isAt: (playerId: PlayerId, game: string, rev: number) => Effect.Effect<boolean>;
    // Whatever else writes a state must raise its `rev` too: Leaf holds a copy while the `rev` is its own; and its standing is then worked out again (`restand`).
    readonly write: (
      playerId: PlayerId,
      game: string,
      state: string,
      guest: boolean,
      now: number,
      dueAt: number | null,
      estate?: Estate,
    ) => Effect.Effect<void>;
    readonly answered: (playerId: PlayerId, game: string, commandId: string) => Effect.Effect<Option.Option<string>>;
    readonly answer: (
      playerId: PlayerId,
      game: string,
      commandId: string,
      rev: number,
      result: string,
    ) => Effect.Effect<boolean>;
    readonly keepNewest: (playerId: PlayerId, game: string) => Effect.Effect<void>;
    readonly log: (playerId: PlayerId, game: string, logged: readonly Logged[], now: number) => Effect.Effect<void>;
    readonly activity: (playerId: PlayerId) => Effect.Effect<readonly ActivityRow[]>;
    readonly count: (playerId: PlayerId, done: number, refused: number, now: number) => Effect.Effect<void>;
    readonly stand: (
      playerId: PlayerId,
      game: string,
      rev: number | null,
      before: Standing | null,
      standing: Standing | null,
      guest: boolean,
      now: number,
    ) => Effect.Effect<void>;
    readonly board: (game: string, playerId: PlayerId) => Effect.Effect<Board>;
    readonly standingsOf: (playerId: PlayerId) => Effect.Effect<ReadonlyMap<string, Placed>>;
    readonly unstood: (most: number) => Effect.Effect<readonly Unstood[]>;
    readonly restand: (playerId: PlayerId, game: string, rev: number, standing: Standing | null) => Effect.Effect<void>;
    readonly given: (playerId: PlayerId, postcards: boolean, now: number) => Effect.Effect<Given>;
    // The Works' land records (`works_lands`): the bodies of those of `ids` kept; and one kept, once, never changed.
    readonly lands: (ids: readonly string[]) => Effect.Effect<Bodies>;
    readonly keepLand: (id: string, body: string, now: number) => Effect.Effect<void>;
    readonly award: (playerId: PlayerId, ids: readonly string[], now: number) => Effect.Effect<void>;
    readonly post: (
      playerId: PlayerId,
      game: GameId,
      rev: number,
      postcard: string | null,
      dueAt: number | null,
    ) => Effect.Effect<void>;
  }
>()("leaf/PlayStore") {
  static readonly layer = Layer.effect(
    PlayStore,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const kept = ({ playerId, game }: { readonly playerId: string; readonly game: string }) => sql`
        CASE WHEN p.rev = s.rev THEN p.postcard END AS postcard FROM play_state AS s
        LEFT JOIN play_postcards AS p USING (player_id, game) WHERE player_id = ${playerId} AND game = ${game}
      `;
      const read = SqlSchema.findOneOption({
        Request: Schema.Struct({ playerId: Schema.String, game: Schema.String }),
        Result: Stored,
        execute: (of) =>
          sql`SELECT s.rev, s.state, s.updated_at AS updatedAt, s.guest, s.born, s.due_at AS dueAt, s.placed, ${kept(of)}`,
      });
      const storedAt = SqlSchema.findOneOption({
        Request: Schema.Struct({ playerId: Schema.String, game: Schema.String }),
        Result: StoredAt,
        execute: (of) => sql`SELECT s.rev, s.due_at AS dueAt, ${kept(of)}`,
      });
      const resume = SqlSchema.findAll({
        Request: Schema.Void,
        Result: Watched,
        execute: () => sql`DELETE FROM works_watched RETURNING player_id AS playerId, asked_at AS askedAt`,
      });
      const due = SqlSchema.findAll({
        Request: Schema.Struct({ game: Schema.String, now: Schema.Int }),
        Result: Schema.Struct({ playerId: PlayerUuid }),
        execute: ({ game, now }) => sql`
          SELECT player_id AS playerId FROM play_state WHERE game = ${game} AND due_at < ${now} ORDER BY due_at
        `,
      });
      const firstDue = SqlSchema.findAll({
        Request: Schema.Void,
        Result: Schema.Struct({ game: Schema.String, dueAt: Schema.Int }),
        execute: () =>
          sql`SELECT game, MIN(due_at) AS dueAt FROM play_state WHERE due_at IS NOT NULL GROUP BY game ORDER BY game`,
      });
      const answered = SqlSchema.findOneOption({
        Request: Schema.Struct({ playerId: Schema.String, game: Schema.String, commandId: Schema.String }),
        Result: Answered,
        execute: ({ playerId, game, commandId }) => sql`
          SELECT result FROM play_commands WHERE player_id = ${playerId} AND game = ${game} AND command_id = ${commandId}
        `,
      });
      const activity = SqlSchema.findAll({
        Request: Schema.String,
        Result: Activity,
        execute: (playerId) => sql`
          SELECT id, player_id AS playerId, at, game, kind, data FROM activity WHERE player_id = ${playerId} ORDER BY id
        `,
      });
      const place = sql`(SELECT count(*) FROM standings AS o WHERE o.game = s.game AND o.score > s.score) + 1`;
      const top = SqlSchema.findAll({
        Request: Schema.String,
        Result: Stood,
        execute: (game) => sql`
          SELECT ${place} AS place, score, also, player_id AS playerId, guest FROM standings AS s
          WHERE game = ${game} AND score > 0
          ORDER BY score DESC, updated_at, player_id LIMIT ${BOARD_MOST}
        `,
      });
      const own = SqlSchema.findOneOption({
        Request: Schema.Struct({ playerId: Schema.String, game: Schema.String }),
        Result: Own,
        execute: ({ playerId, game }) => sql`
          SELECT ${place} AS place, score, also FROM standings AS s
          WHERE player_id = ${playerId} AND game = ${game} AND score > 0
        `,
      });
      const standingsOf = SqlSchema.findAll({
        Request: Schema.String,
        Result: Schema.Struct({ ...Own.fields, game: Schema.String }),
        execute: (playerId) => sql`
          SELECT game, ${place} AS place, score, also FROM standings AS s WHERE player_id = ${playerId} ORDER BY game
        `,
      });

      return PlayStore.of({
        read: (playerId, game) => read({ playerId, game }).pipe(Effect.orDie),
        storedAt: (playerId, game) => storedAt({ playerId, game }).pipe(Effect.orDie),
        handOver: (watched) =>
          sql
            .withTransaction(
              Effect.gen(function* () {
                yield* sql`DELETE FROM works_watched`;
                for (const row of watched) yield* sql`INSERT INTO works_watched ${sql.insert(row)}`;
              }),
            )
            .pipe(Effect.orDie),
        resume: resume().pipe(Effect.orDie),
        lands: (ids) =>
          ids.length === 0
            ? Effect.succeed(new Map())
            : sql<{ id: string; body: string }>`SELECT id, body FROM works_lands WHERE ${sql.in("id", ids)}`.pipe(
                Effect.map((rows) => new Map(rows.map((r) => [r.id, r.body]))),
                Effect.orDie,
              ),
        keepLand: (id, body, now) =>
          sql`INSERT INTO works_lands (id, body, made_at) VALUES (${id}, ${body}, ${now}) ON CONFLICT (id) DO NOTHING`.pipe(
            Effect.asVoid,
            Effect.orDie,
          ),
        due: (game, now) =>
          due({ game, now }).pipe(
            Effect.map((rows) => rows.map((row) => row.playerId)),
            Effect.orDie,
          ),
        firstDue: firstDue(undefined).pipe(
          Effect.map((rows) => new Map(rows.map((row) => [row.game, row.dueAt]))),
          Effect.orDie,
        ),
        rest: (playerId, game, rev, reads) => {
          const rested = sql`UPDATE play_state SET due_at = NULL WHERE player_id = ${playerId} AND game = ${game} AND rev = ${rev}`;
          // A codec fix that makes such states read again needs its migration to make that game's states with a null postcard due once: the town's reads alone will not.
          const toldNothing = sql`
            INSERT INTO play_postcards (player_id, game, rev, postcard)
            SELECT player_id, game, rev, NULL FROM play_state WHERE player_id = ${playerId} AND game = ${game} AND rev = ${rev}
            ON CONFLICT (player_id, game) DO UPDATE SET rev = excluded.rev, postcard = NULL
          `;
          return (reads ? rested : sql.withTransaction(Effect.andThen(rested, toldNothing))).pipe(
            Effect.asVoid,
            Effect.orDie,
          );
        },
        create: (playerId, game, state, guest, now, dueAt, estate) =>
          sql`
            INSERT INTO play_state (player_id, game, rev, state, guest, updated_at, born, due_at, stood, estate_w, estate_h, estate_rev)
            VALUES (${playerId}, ${game}, 0, ${state}, ${guest ? 1 : 0}, ${now}, ${now}, ${dueAt}, 0, ${estate?.w ?? null}, ${estate?.h ?? null}, ${estate ? 0 : null})
            ON CONFLICT (player_id, game) DO NOTHING
            RETURNING rev
          `.pipe(
            Effect.map((rows) => rows.length > 0),
            Effect.orDie,
          ),
        isAt: (playerId, game, rev) =>
          sql`SELECT rev FROM play_state WHERE player_id = ${playerId} AND game = ${game} AND rev = ${rev}`.pipe(
            Effect.map((rows) => rows.length > 0),
            Effect.orDie,
          ),
        write: (playerId, game, state, guest, now, dueAt, estate) =>
          sql`
            UPDATE play_state SET rev = rev + 1, state = ${state}, guest = ${guest ? 1 : 0}, updated_at = ${now}, due_at = ${dueAt},
            estate_w = ${estate?.w ?? null}, estate_h = ${estate?.h ?? null}, estate_rev = ${estate ? sql`rev + 1` : null},
            stood = rev + 1 WHERE player_id = ${playerId} AND game = ${game}
          `.pipe(Effect.asVoid, Effect.orDie),
        answered: (playerId, game, commandId) =>
          answered({ playerId, game, commandId }).pipe(Effect.map(Option.map((row) => row.result)), Effect.orDie),
        answer: (playerId, game, commandId, rev, result) =>
          sql`
            INSERT INTO play_commands (player_id, game, command_id, rev, result)
            VALUES (${playerId}, ${game}, ${commandId}, ${rev}, ${result})
            ON CONFLICT (player_id, game, command_id) DO NOTHING
            RETURNING id
          `.pipe(
            Effect.map((rows) => rows.length > 0),
            Effect.orDie,
          ),
        keepNewest: (playerId, game) =>
          sql`
            DELETE FROM play_commands
            WHERE player_id = ${playerId} AND game = ${game} AND id <= (
              SELECT id FROM play_commands WHERE player_id = ${playerId} AND game = ${game}
              ORDER BY id DESC LIMIT 1 OFFSET ${ANSWERS_KEPT}
            )
          `.pipe(Effect.asVoid, Effect.orDie),
        activity: (playerId) => activity(playerId).pipe(Effect.orDie),
        count: (playerId, done, refused, now) =>
          done === 0 && refused === 0
            ? Effect.void
            : sql`
                INSERT INTO command_days (player_id, day, done, refused)
                VALUES (${playerId}, ${utcDay(now) * DAY_MS}, ${done}, ${refused})
                ON CONFLICT (player_id, day) DO UPDATE SET done = done + excluded.done, refused = refused + excluded.refused
              `.pipe(Effect.asVoid, Effect.orDie),
        board: (game, playerId) => Effect.all({ top: top(game), you: own({ playerId, game }) }).pipe(Effect.orDie),
        standingsOf: (playerId) =>
          standingsOf(playerId).pipe(
            Effect.map((rows) => new Map(rows.map(({ game, ...placed }) => [game, placed]))),
            Effect.orDie,
          ),
        ...givenIn(sql, yield* Events),
        ...standingsIn(sql),
        ...loggingIn(sql),
      });
    }),
  );
}

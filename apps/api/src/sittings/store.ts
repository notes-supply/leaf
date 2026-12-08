import type { PlayerId } from "@sequoia-leaf/core";
import { Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

export type StageAt = "open" | "carousel" | "plan" | "fight" | "over";

const Stored = Schema.Struct({ rev: Schema.Int, state: Schema.String, dueAt: Schema.NullOr(Schema.Int) });

const Open = Schema.Struct({ id: Schema.String, state: Schema.String, openedAt: Schema.Int });

const Record = Schema.Struct({ played: Schema.Int, won: Schema.Int, four: Schema.Int });
export type Record = typeof Record.Type;

export interface Writing {
  readonly state: string;
  readonly stage: StageAt;
  readonly dueAt: number | null;
  readonly endedAt: number | null;
}

export interface Place {
  readonly player: string;
  readonly place: number;
}

const Count = Schema.Struct({ n: Schema.Int });
const Moments = Schema.Struct({ now: Schema.Int, most: Schema.Int });

function sittingsIn(sql: SqlClient.SqlClient) {
  const read = SqlSchema.findOneOption({
    Request: Schema.String,
    Result: Stored,
    execute: (id) => sql`SELECT rev, state, due_at AS dueAt FROM raid_sittings WHERE id = ${id}`,
  });
  const at = SqlSchema.findOneOption({
    Request: Schema.String,
    Result: Schema.Struct({ rev: Stored.fields.rev, dueAt: Stored.fields.dueAt }),
    execute: (id) => sql`SELECT rev, due_at AS dueAt FROM raid_sittings WHERE id = ${id}`,
  });
  const open = SqlSchema.findAll({
    Request: Moments,
    Result: Open,
    execute: ({ now, most }) => sql`
      SELECT id, state, opened_at AS openedAt FROM raid_sittings
      WHERE stage = 'open' AND due_at > ${now}
        AND NOT EXISTS (SELECT 1 FROM raid_sitting_calls WHERE sitting = raid_sittings.id)
      ORDER BY opened_at, id LIMIT ${most}
    `,
  });
  const lobbies = SqlSchema.findAll({
    Request: Schema.Int,
    Result: Schema.Struct({ id: Schema.String, state: Schema.String }),
    execute: (most) =>
      sql`SELECT id, state FROM raid_sittings WHERE stage = 'open' ORDER BY opened_at, id LIMIT ${most}`,
  });
  const due = SqlSchema.findAll({
    Request: Moments,
    Result: Schema.Struct({ id: Schema.String }),
    execute: ({ now, most }) =>
      sql`SELECT id FROM raid_sittings WHERE due_at <= ${now} ORDER BY due_at, id LIMIT ${most}`,
  });
  const notOver = SqlSchema.findOne({
    Request: Schema.Void,
    Result: Count,
    execute: () => sql`SELECT count(*) AS n FROM raid_sittings WHERE ended_at IS NULL`,
  });
  const openedSince = SqlSchema.findOne({
    Request: Schema.Struct({ player: Schema.String, since: Schema.Int }),
    Result: Count,
    execute: ({ player, since }) =>
      sql`SELECT count(*) AS n FROM raid_sittings WHERE opened_by = ${player} AND opened_at > ${since}`,
  });
  return {
    read: (id: string) => read(id).pipe(Effect.orDie),
    at: (id: string) => at(id).pipe(Effect.orDie),
    open: (now: number, most: number) => open({ now, most }).pipe(Effect.orDie),
    lobbies: (most: number) => lobbies(most).pipe(Effect.orDie),
    due: (now: number, most: number) =>
      due({ now, most }).pipe(
        Effect.map((rows) => rows.map((row) => row.id)),
        Effect.orDie,
      ),
    notOver: notOver(undefined).pipe(
      Effect.map((row) => row.n),
      Effect.orDie,
    ),
    openedSince: (player: PlayerId, since: number) =>
      openedSince({ player, since }).pipe(
        Effect.map((row) => row.n),
        Effect.orDie,
      ),
  };
}

function seatsIn(sql: SqlClient.SqlClient) {
  const seatOf = SqlSchema.findOneOption({
    Request: Schema.String,
    Result: Schema.Struct({ sitting: Schema.String }),
    execute: (player) => sql`SELECT sitting FROM raid_sitting_seats WHERE player_id = ${player}`,
  });
  const seatsAt = SqlSchema.findAll({
    Request: Schema.String,
    Result: Schema.Struct({ player: Schema.String }),
    execute: (id) => sql`SELECT player_id AS player FROM raid_sitting_seats WHERE sitting = ${id}`,
  });
  const record = SqlSchema.findOne({
    Request: Schema.String,
    Result: Record,
    execute: (player) => sql`
      SELECT count(*) AS played, coalesce(sum(place = 1), 0) AS won, coalesce(sum(place <= 4), 0) AS four
      FROM raid_sitting_places WHERE player_id = ${player}
    `,
  });
  return {
    seatOf: (player: string) => seatOf(player).pipe(Effect.map(Option.map((row) => row.sitting)), Effect.orDie),
    seatsAt: (id: string) =>
      seatsAt(id).pipe(
        Effect.map((rows) => rows.map((row) => row.player)),
        Effect.orDie,
      ),
    record: (player: PlayerId) => record(player).pipe(Effect.orDie),
    seat: (player: string, id: string, now: number) =>
      Effect.gen(function* () {
        yield* sql`
          INSERT INTO raid_sitting_seats (player_id, sitting, since) VALUES (${player}, ${id}, ${now})
          ON CONFLICT (player_id) DO NOTHING
        `;
        const held = yield* seatOf(player);
        return Option.isSome(held) && held.value.sitting === id;
      }).pipe(Effect.orDie),
    unseat: (id: string, players: readonly string[]) =>
      players.length === 0
        ? Effect.void
        : sql`DELETE FROM raid_sitting_seats WHERE sitting = ${id} AND ${sql.in("player_id", players)}`.pipe(
            Effect.asVoid,
            Effect.orDie,
          ),
    place: (id: string, places: readonly Place[], seats: number, ended: number) =>
      Effect.forEach(
        places,
        ({ player, place }) => sql`
          INSERT INTO raid_sitting_places (sitting, player_id, place, seats, ended)
          VALUES (${id}, ${player}, ${place}, ${seats}, ${ended})
          ON CONFLICT (sitting, player_id) DO NOTHING
        `,
        { discard: true },
      ).pipe(Effect.orDie),
  };
}

function callsIn(sql: SqlClient.SqlClient) {
  const callAt = SqlSchema.findOneOption({
    Request: Schema.String,
    Result: Schema.Struct({ sitting: Schema.String }),
    execute: (instance) => sql`SELECT sitting FROM raid_sitting_calls WHERE instance = ${instance}`,
  });
  const callOf = SqlSchema.findOneOption({
    Request: Schema.String,
    Result: Schema.Struct({ instance: Schema.String }),
    execute: (id) => sql`SELECT instance FROM raid_sitting_calls WHERE sitting = ${id}`,
  });
  return {
    callAt: (instance: string) => callAt(instance).pipe(Effect.map(Option.map((row) => row.sitting)), Effect.orDie),
    callOf: (id: string) => callOf(id).pipe(Effect.map(Option.map((row) => row.instance)), Effect.orDie),
    call: (instance: string, id: string, now: number) =>
      Effect.gen(function* () {
        yield* sql`
          DELETE FROM raid_sitting_calls WHERE instance = ${instance}
            AND sitting IN (SELECT id FROM raid_sittings WHERE ended_at IS NOT NULL)
        `;
        const made = yield* sql`
          INSERT INTO raid_sitting_calls (instance, sitting, since) VALUES (${instance}, ${id}, ${now})
          ON CONFLICT (instance) DO NOTHING RETURNING sitting
        `;
        return made.length > 0;
      }).pipe(Effect.orDie),
  };
}

function writesIn(sql: SqlClient.SqlClient) {
  return {
    create: (id: string, by: PlayerId, now: number, writing: Writing) =>
      sql`
        INSERT INTO raid_sittings (id, state, rev, opened_by, opened_at, stage, due_at, ended_at)
        VALUES (${id}, ${writing.state}, 0, ${by}, ${now}, ${writing.stage}, ${writing.dueAt}, ${writing.endedAt})
      `.pipe(Effect.asVoid, Effect.orDie),
    isAt: (id: string, rev: number) =>
      sql`SELECT rev FROM raid_sittings WHERE id = ${id} AND rev = ${rev}`.pipe(
        Effect.map((rows) => rows.length > 0),
        Effect.orDie,
      ),
    write: (id: string, rev: number, writing: Writing) =>
      sql`
        UPDATE raid_sittings SET state = ${writing.state}, rev = rev + 1, stage = ${writing.stage},
          due_at = ${writing.dueAt}, ended_at = ${writing.endedAt}
        WHERE id = ${id} AND rev = ${rev} RETURNING rev
      `.pipe(
        Effect.map((rows) => rows.length > 0),
        Effect.orDie,
      ),
    shelve: (id: string, rev: number, now: number) =>
      sql
        .withTransaction(
          Effect.gen(function* () {
            const shelved = yield* sql`
              UPDATE raid_sittings SET stage = 'over', due_at = NULL, ended_at = ${now}
              WHERE id = ${id} AND rev = ${rev} AND ended_at IS NULL RETURNING id
            `;
            if (shelved.length > 0) yield* sql`DELETE FROM raid_sitting_seats WHERE sitting = ${id}`;
          }),
        )
        .pipe(Effect.orDie),
    letGo: (before: number) =>
      sql`DELETE FROM raid_sittings WHERE ended_at < ${before}`.pipe(Effect.asVoid, Effect.orDie),
  };
}

export const sittingStore = Effect.map(SqlClient.SqlClient, (sql) => ({
  ...sittingsIn(sql),
  ...seatsIn(sql),
  ...callsIn(sql),
  ...writesIn(sql),
}));

export type SittingStore = Effect.Success<typeof sittingStore>;

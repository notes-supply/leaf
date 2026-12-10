import { DAY_MS, type Held, muteMinutes, type PlayerId, utcDay } from "@sequoia-leaf/core";
import { Clock, Context, Effect, Layer, Queue, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { Tuning } from "../tuning/tuning.ts";
import { PlayerUuid } from "../wire.ts";

const MINUTE = 60_000;
const PRUNE_EVERY = 60 * MINUTE;
/** The most lines staff read at once (`GET /v1/game/admin/talk`), newest first. */
export const LINES_READ = 200;

/** What became of a line: said to the room, its sender gone before the verdict, or held. */
export type Outcome = "said" | "left" | Held;

/** A line as `talk_lines` keeps it: by player id, never by name. */
export interface Kept {
  readonly at: number;
  readonly player: PlayerId;
  readonly room: string;
  readonly text: string;
  readonly outcome: Outcome;
  readonly unsafe: number | null;
  readonly label: string | null;
}

/** A player's last mute: `by` is null for one their strikes earned; `times` counts strike mutes on `at`'s UTC day. */
export interface Mute {
  readonly until: number;
  readonly why: string;
  readonly by: PlayerId | null;
  readonly at: number;
  readonly times: number;
}

const MuteRow = Schema.Struct({
  playerId: PlayerUuid,
  until: Schema.Int,
  why: Schema.String,
  by: Schema.NullOr(PlayerUuid),
  at: Schema.Int,
  times: Schema.Int,
});

const LineRow = Schema.Struct({
  n: Schema.Int,
  at: Schema.Int,
  playerId: PlayerUuid,
  room: Schema.String,
  text: Schema.String,
  outcome: Schema.String,
  unsafe: Schema.NullOr(Schema.Finite),
  label: Schema.NullOr(Schema.String),
  reports: Schema.Int,
});
export type LineRead = typeof LineRow.Type;

/**
 * What talk keeps: the lines (`talk_lines`), mutes (`talk_mutes`, held in memory too, so the live
 * gates read them without waiting), strikes (memory only) and reports (`talk_reports`).
 */
export class Talk extends Context.Service<
  Talk,
  {
    /** Until when a player is muted, or null. */
    readonly mutedUntil: (player: PlayerId, now: number) => number | null;
    /** A strike (`barred` or `unkind`): the mute's end when it is the one that mutes them, else null. */
    readonly strike: (player: PlayerId, why: "barred" | "unkind", now: number) => number | null;
    /** Keeps a line; its number. Lines older than the `talk` data's `keep_days` go as lines are kept. */
    readonly keep: (line: Kept) => Effect.Effect<number>;
    readonly mute: (player: PlayerId, minutes: number, why: string, by: PlayerId) => Effect.Effect<Mute>;
    readonly unmute: (player: PlayerId, by: PlayerId) => Effect.Effect<Mute | null>;
    readonly muteOf: (player: PlayerId) => Mute | null;
    readonly lines: (player: PlayerId | null) => Effect.Effect<readonly LineRead[]>;
    /** A report of a line said to a room; false when no such line was said. One a player and line. */
    readonly report: (n: number, by: PlayerId) => Effect.Effect<boolean>;
  }
>()("leaf/Talk") {
  static readonly layer = Layer.effect(
    Talk,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const tuning = yield* Tuning;
      const now = yield* Clock.currentTimeMillis;
      const mutes = new Map<PlayerId, Mute>();
      const strikes = new Map<PlayerId, number[]>();
      const pruned = { at: Number.NEGATIVE_INFINITY };

      const kept = SqlSchema.findAll({
        Request: Schema.Int,
        Result: MuteRow,
        execute: (since) => sql`
          SELECT player_id AS playerId, until, why, by, at, times FROM talk_mutes WHERE until > ${since} OR at >= ${since - DAY_MS}
        `,
      });
      for (const { playerId, ...mute } of yield* Effect.orDie(kept(now))) mutes.set(playerId, mute);

      // Whatever is in memory is what is written, so writes that cross land as the last change left it.
      const written = (player: PlayerId) =>
        Effect.suspend(() => {
          const mute = mutes.get(player);
          if (mute === undefined) return Effect.void;
          return Effect.orDie(sql`
            INSERT INTO talk_mutes (player_id, until, why, by, at, times)
            VALUES (${player}, ${mute.until}, ${mute.why}, ${mute.by}, ${mute.at}, ${mute.times})
            ON CONFLICT (player_id) DO UPDATE SET
              until = excluded.until, why = excluded.why, by = excluded.by, at = excluded.at, times = excluded.times
          `);
        });
      const toWrite = yield* Queue.unbounded<PlayerId>();
      yield* Effect.forkScoped(Effect.forever(Effect.flatMap(Queue.take(toWrite), written)));
      // A strike mute made as Leaf stops is written before the database closes.
      yield* Effect.addFinalizer(() =>
        Effect.flatMap(Queue.clear(toWrite), (left) => Effect.forEach(left, written, { discard: true })),
      );

      const sameDay = (mute: Mute | undefined, at: number) =>
        mute !== undefined && utcDay(mute.at) === utcDay(at) ? mute.times : 0;

      const strike = (player: PlayerId, why: "barred" | "unkind", at: number): number | null => {
        const data = tuning.talk();
        const recent = (strikes.get(player) ?? []).filter((t) => at - t < data.strikes.minutes * MINUTE);
        recent.push(at);
        const was = mutes.get(player);
        if ((was !== undefined && was.until > at) || recent.length < data.strikes.count) {
          strikes.set(player, recent);
          return null;
        }
        strikes.delete(player);
        const earlier = sameDay(was, at);
        const until = at + muteMinutes(data, earlier) * MINUTE;
        mutes.set(player, { until, why, by: null, at, times: earlier + 1 });
        Queue.offerUnsafe(toWrite, player);
        return until;
      };

      const prune = (at: number) =>
        Effect.gen(function* () {
          if (at - pruned.at < PRUNE_EVERY) return;
          pruned.at = at;
          const before = at - tuning.talk().keep_days * DAY_MS;
          yield* sql`DELETE FROM talk_lines WHERE at < ${before}`;
          yield* sql`DELETE FROM talk_reports WHERE at < ${before}`;
        });

      const inserted = SqlSchema.findOne({
        Request: Schema.Struct({
          at: Schema.Int,
          player: Schema.String,
          room: Schema.String,
          text: Schema.String,
          outcome: Schema.String,
          unsafe: Schema.NullOr(Schema.Finite),
          label: Schema.NullOr(Schema.String),
        }),
        Result: Schema.Struct({ n: Schema.Int }),
        execute: (l) => sql`
          INSERT INTO talk_lines (at, player_id, room, text, outcome, unsafe, label)
          VALUES (${l.at}, ${l.player}, ${l.room}, ${l.text}, ${l.outcome}, ${l.unsafe}, ${l.label})
          RETURNING n
        `,
      });
      const keep = (line: Kept) =>
        Effect.gen(function* () {
          yield* prune(yield* Clock.currentTimeMillis);
          return (yield* inserted(line)).n;
        }).pipe(Effect.orDie);

      const read = SqlSchema.findAll({
        Request: Schema.NullOr(Schema.String),
        Result: LineRow,
        execute: (player) => sql`
          SELECT n, at, player_id AS playerId, room, text, outcome, unsafe, label,
                 (SELECT count(*) FROM talk_reports AS r WHERE r.n = l.n) AS reports
          FROM talk_lines AS l
          ${player === null ? sql`` : sql`WHERE player_id = ${player}`}
          ORDER BY n DESC LIMIT ${LINES_READ}
        `,
      });

      const mute = (player: PlayerId, minutes: number, why: string, by: PlayerId) =>
        Effect.gen(function* () {
          const at = yield* Clock.currentTimeMillis;
          const muted: Mute = { until: at + minutes * MINUTE, why, by, at, times: sameDay(mutes.get(player), at) };
          mutes.set(player, muted);
          yield* written(player);
          return muted;
        });

      const unmute = (player: PlayerId, by: PlayerId) =>
        Effect.gen(function* () {
          const at = yield* Clock.currentTimeMillis;
          const was = mutes.get(player);
          if (was === undefined) return null;
          // Kept, ended now: a strike mute later that day still counts the ones before.
          const ended: Mute = { ...was, until: Math.min(was.until, at), by };
          mutes.set(player, ended);
          strikes.delete(player);
          yield* written(player);
          return ended;
        });

      const report = (n: number, by: PlayerId) =>
        Effect.gen(function* () {
          const at = yield* Clock.currentTimeMillis;
          const said = yield* sql`SELECT 1 FROM talk_lines WHERE n = ${n} AND outcome = 'said'`;
          if (said.length === 0) return false;
          yield* sql`INSERT INTO talk_reports (n, by, at) VALUES (${n}, ${by}, ${at}) ON CONFLICT DO NOTHING`;
          return true;
        }).pipe(Effect.orDie);

      return Talk.of({
        mutedUntil: (player, at) => {
          const until = mutes.get(player)?.until;
          return until !== undefined && until > at ? until : null;
        },
        strike,
        keep,
        mute,
        unmute,
        muteOf: (player) => mutes.get(player) ?? null,
        lines: (player) => Effect.orDie(read(player)),
        report,
      });
    }),
  );
}

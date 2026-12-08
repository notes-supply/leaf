import {
  ACT_EVERY_MS,
  EARN_SOURCES,
  type Period,
  type PlayerId,
  RAID_KEYS,
  type RaidKey,
  rankTally,
  STAY_MS,
  talliedActs,
  TALLY_KEPT_MS,
  TALLY_SHOWN,
  type TallyBoard,
  tallyBoard,
  type TallyStat,
  utcWeekStart,
} from "@sequoia-leaf/core";
import { Cache, Clock, Context, Duration, Effect, Layer, Schema } from "effect";
import { SqlClient, type SqlError, type Statement } from "effect/sql";

import { Allowances } from "../allowance.ts";
import { PlayerNames } from "../game/names.ts";
import { PlayerUuid } from "../wire.ts";

export const tally = (sql: SqlClient.SqlClient, playerId: PlayerId, stat: TallyStat, n: number, now: number) =>
  n <= 0
    ? Effect.void
    : sql`
        INSERT INTO tallies (player_id, stat, n, week, week_n, at)
        VALUES (${playerId}, ${stat}, ${n}, ${utcWeekStart(now)}, ${n}, ${now})
        ON CONFLICT (player_id, stat) DO UPDATE SET
          n = n + excluded.n,
          week_n = CASE
            WHEN excluded.week = week THEN week_n + excluded.week_n
            WHEN excluded.week > week THEN excluded.week_n
            ELSE week_n
          END,
          week = max(week, excluded.week),
          at = max(at, excluded.at)
      `.pipe(Effect.asVoid);

type Source = (
  sql: SqlClient.SqlClient,
  week: number | null,
) => Effect.Effect<ReadonlyArray<unknown>, SqlError.SqlError>;

const since = (sql: SqlClient.SqlClient, column: string, week: number | null): Statement.Fragment[] =>
  week === null ? [] : [sql`${sql(column)} >= ${week}`];

const activities =
  (of: {
    readonly kind?: "raid" | "war";
    readonly raid?: RaidKey;
    readonly claim?: true;
    readonly rating?: true;
  }): Source =>
  (sql, week) => sql`
    SELECT player_id AS playerId, ${of.rating ? sql`sum(season_rating)` : sql`count(*)`} AS value, max(occurred_at) AS at
    FROM activities
    WHERE ${sql.and([
      ...(of.kind === undefined ? [] : [sql`kind = ${of.kind}`]),
      ...(of.raid === undefined ? [] : [sql`raid = ${of.raid}`]),
      ...(of.claim ? [sql`in_claim = 1`] : []),
      ...since(sql, "occurred_at", week),
    ])}
    GROUP BY player_id
  `;

const standing =
  (game: "works" | "raid", tier = false): Source =>
  (sql) => sql`
    SELECT player_id AS playerId, ${tier ? sql`coalesce(json_extract(also, '$.tier'), 0)` : sql`score`} AS value,
           updated_at AS at
    FROM standings WHERE game = ${game}
  `;

const counter =
  (stat: TallyStat): Source =>
  (sql, week) =>
    week === null
      ? sql`SELECT player_id AS playerId, n AS value, at FROM tallies WHERE stat = ${stat} AND n > 0`
      : sql`
          SELECT player_id AS playerId, week_n AS value, at FROM tallies
          WHERE stat = ${stat} AND week = ${week} AND week_n > 0
        `;

const stays =
  (by: "visitor_id" | "owner_id"): Source =>
  (sql, week) => sql`
    SELECT ${sql(by)} AS playerId, count(*) AS value, ${week === null ? sql`max(first_at)` : sql`max(last_at)`} AS at
    FROM camp_visits WHERE ${sql.and(since(sql, "last_at", week))} GROUP BY 1
  `;

const EARNED = EARN_SOURCES.filter((source) => source !== "staff");

export const SOURCES: Readonly<Record<string, Source>> = {
  raids: activities({ kind: "raid" }),
  ...Object.fromEntries(RAID_KEYS.map((raid) => [`raid-${raid}`, activities({ kind: "raid", raid })])),
  wars: activities({ kind: "war" }),
  defences: activities({ kind: "war", claim: true }),
  rating: activities({ rating: true }),
  quests: (sql, week) => sql`
    SELECT player_id AS playerId, count(*) AS value, max(completed_at) AS at FROM quests
    WHERE ${sql.and([sql`completed_at IS NOT NULL`, ...since(sql, "completed_at", week)])} GROUP BY player_id
  `,
  leaf: (sql, week) => sql`
    SELECT player_id AS playerId, sum(balance_delta) AS value, max(created_at) AS at FROM ledger_entries
    WHERE ${sql.and([sql.in("origin", EARNED), ...since(sql, "created_at", week)])} GROUP BY player_id
  `,
  level: (sql) => sql`SELECT player_id AS playerId, xp AS value, updated_at AS at FROM accounts`,
  milestones: (sql, week) => sql`
    SELECT player_id AS playerId, sum(CASE kind WHEN 'reversal' THEN -1 ELSE 1 END) AS value, max(created_at) AS at
    FROM ledger_entries WHERE ${sql.and([sql`origin = 'achievement'`, ...since(sql, "created_at", week)])}
    GROUP BY player_id
  `,
  yards: standing("works"),
  tier: standing("works", true),
  orders: counter("works_orders"),
  "works-time": counter("played:works"),
  "runs-won": counter("raid_wins"),
  rooms: counter("raid_rooms"),
  bosses: standing("raid"),
  "raid-time": counter("played:raid"),
  "town-time": counter("played:town"),
  dozing: counter("afk:town"),
  crab: counter("crab"),
  greeted: counter("greeted"),
  waves: counter("waves"),
  taps: counter("taps"),
  logs: counter("logs"),
  rolls: counter("rolls"),
  camps: stays("visitor_id"),
  visitors: stays("owner_id"),
  likes: (sql) => sql`
    SELECT owner_id AS playerId, count(*) AS value, max(at) AS at FROM camp_likes WHERE liked = 1 GROUP BY owner_id
  `,
};

const Row = Schema.Struct({ playerId: PlayerUuid, value: Schema.Number, at: Schema.Number });
const decodeRows = Schema.decodeUnknownEffect(Schema.Array(Row));
const Guest = Schema.Struct({ playerId: Schema.String, guest: Schema.BooleanFromBit });
const decodeGuests = Schema.decodeUnknownEffect(Schema.Array(Guest));

export interface Place {
  readonly place: number;
  readonly score: number;
}

export interface Listed extends Place {
  readonly playerId: PlayerId;
  readonly name: string;
  readonly guest: boolean;
}

export interface Shown {
  readonly from: number | null;
  readonly top: readonly Listed[];
  readonly you: Place | null;
}

interface Worked {
  readonly top: readonly Listed[];
  readonly places: ReadonlyMap<string, Place>;
}

const STAY_GAP_MS = 3 * STAY_MS;
const HELD = 1000;

export class Tallies extends Context.Service<
  Tallies,
  {
    readonly acted: (playerId: PlayerId, kind: string, arg: string, now: number) => Effect.Effect<void>;
    readonly visited: (visitor: PlayerId, owner: PlayerId, now: number) => Effect.Effect<void>;
    readonly board: (board: TallyBoard, period: Period, caller: PlayerId) => Effect.Effect<Shown>;
  }
>()("leaf/Tallies") {
  static readonly layer = Layer.effect(
    Tallies,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const names = yield* PlayerNames;
      const acts = new Map(
        Object.entries(ACT_EVERY_MS).map(([stat, ms]) => [stat, new Allowances([{ rate: 1000 / ms, burst: 1 }], HELD)]),
      );
      const camps = new Map<string, { owner: string; since: number; last: number; counted: boolean }>();

      const work = (key: string) =>
        Effect.gen(function* () {
          const [id = "", period = "", week = ""] = key.split("|");
          const board = tallyBoard(id);
          const source = SOURCES[id];
          if (board === undefined || source === undefined) return { top: [], places: new Map() } satisfies Worked;
          const rows = yield* source(sql, period === "week" ? Number(week) : null).pipe(Effect.flatMap(decodeRows));
          const ranked = rankTally(board.unit, rows);
          const top = ranked.slice(0, TALLY_SHOWN);
          const ids = top.map((r) => r.playerId);
          const named = yield* names.of(ids);
          const guests =
            ids.length === 0
              ? []
              : yield* sql`SELECT player_id AS playerId, guest FROM players_seen WHERE ${sql.in("player_id", ids)}`.pipe(
                  Effect.flatMap(decodeGuests),
                );
          const guest = new Set(guests.filter((g) => g.guest).map((g) => g.playerId));
          return {
            top: top.map(({ playerId, place, score }) => ({
              playerId,
              place,
              score,
              name: named.get(playerId) ?? "Someone",
              guest: guest.has(playerId),
            })),
            places: new Map(ranked.map((r) => [r.playerId, { place: r.place, score: r.score }])),
          } satisfies Worked;
        }).pipe(Effect.orDie);
      const worked = yield* Cache.makeWith(work, { capacity: 256, timeToLive: () => Duration.millis(TALLY_KEPT_MS) });

      return Tallies.of({
        acted: (playerId, kind, arg, now) =>
          Effect.forEach(
            talliedActs(kind, arg).filter((stat) => acts.get(stat)?.take(playerId, now, [1]) === true),
            (stat) => tally(sql, playerId, stat, 1, now),
            { discard: true },
          ).pipe(Effect.orDie),
        visited: (visitor, owner, now) =>
          Effect.suspend(() => {
            if (visitor === owner) return Effect.void;
            const stay = camps.get(visitor);
            if (stay === undefined || stay.owner !== owner || now - stay.last > STAY_GAP_MS) {
              if (camps.size > HELD) for (const [id, s] of camps) if (now - s.last > STAY_GAP_MS) camps.delete(id);
              camps.set(visitor, { owner, since: now, last: now, counted: false });
              return Effect.void;
            }
            stay.last = now;
            if (stay.counted || now - stay.since < STAY_MS) return Effect.void;
            stay.counted = true;
            return sql`
              INSERT INTO camp_visits (visitor_id, owner_id, first_at, last_at) VALUES (${visitor}, ${owner}, ${now}, ${now})
              ON CONFLICT (visitor_id, owner_id) DO UPDATE SET last_at = excluded.last_at
            `.pipe(Effect.asVoid, Effect.orDie);
          }),
        board: (board, period, caller) =>
          Effect.gen(function* () {
            const week = utcWeekStart(yield* Clock.currentTimeMillis);
            const { top, places } = yield* Cache.get(worked, `${board.id}|${period}|${week}`);
            return { from: period === "week" ? week : null, top, you: places.get(caller) ?? null };
          }),
      });
    }),
  );
}

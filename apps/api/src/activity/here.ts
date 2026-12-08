import { DAY_MS, type PlayerId, VISIT_RULES } from "@sequoia-leaf/core";
import { Effect, Schema } from "effect";
import { type SqlClient, SqlSchema, type Statement } from "effect/sql";

import { PlayerUuid } from "../wire.ts";

export const PRESENT_FOR_MS = VISIT_RULES.silentMs;
export const PRESENT_MOST = 50;
export const RESTING_MOST = 24;

export interface CampOwner {
  readonly playerId: PlayerId;
  readonly name: string;
}

export interface Seen {
  readonly playerId: PlayerId;
  readonly username: string;
  readonly place: string;
  readonly camp: CampOwner | null;
  readonly guest: boolean;
  readonly seenAt: number;
}

export interface Present extends Seen {
  readonly live: boolean;
  readonly since: number;
}

export interface Here {
  readonly present: readonly Present[];
  readonly resting: readonly Seen[];
  readonly gone: readonly Seen[];
}

const Latest = Schema.Struct({
  playerId: PlayerUuid,
  username: Schema.String,
  place: Schema.String,
  campOwner: Schema.NullOr(PlayerUuid),
  campOwnerName: Schema.NullOr(Schema.String),
  guest: Schema.BooleanFromBit,
  source: Schema.Literals(["room", "call"]),
  enteredAt: Schema.Int,
  heardAt: Schema.Int,
  leftAt: Schema.NullOr(Schema.Int),
  stay: Schema.BooleanFromBit,
});

const campOf = (v: typeof Latest.Type): CampOwner | null =>
  v.place === "camp" && v.campOwner !== null ? { playerId: v.campOwner, name: v.campOwnerName ?? "Someone" } : null;

const seen = (v: typeof Latest.Type): Seen => ({
  playerId: v.playerId,
  username: v.username,
  place: v.place,
  camp: campOf(v),
  guest: v.guest,
  seenAt: v.leftAt ?? v.heardAt,
});
const present = (v: typeof Latest.Type): Present => ({ ...seen(v), live: v.source === "room", since: v.enteredAt });
const byNewest = (a: Seen, b: Seen) => b.seenAt - a.seenAt || (a.playerId < b.playerId ? -1 : 1);
const byName = (a: Seen, b: Seen) =>
  a.username < b.username ? -1 : a.username > b.username ? 1 : a.playerId < b.playerId ? -1 : 1;

export function hereFrom(visits: readonly (typeof Latest.Type)[], now: number): Here {
  const isHere = (v: typeof Latest.Type) => v.leftAt === null && v.heardAt > now - PRESENT_FOR_MS;
  const left = visits.filter((v) => !isHere(v));
  return {
    present: visits.filter(isHere).map(present).toSorted(byNewest).slice(0, PRESENT_MOST).toSorted(byName),
    resting: left
      .filter((v) => v.stay)
      .map(seen)
      .toSorted(byNewest)
      .slice(0, RESTING_MOST),
    gone: left
      .filter((v) => !v.stay)
      .map(seen)
      .toSorted(byNewest)
      .slice(0, RESTING_MOST),
  };
}

export const namedOnLists = (here: Here): PlayerId[] =>
  [...here.present, ...here.resting, ...here.gone].flatMap((p) =>
    [p.guest ? null : p.playerId, p.camp?.playerId ?? null].filter((id) => id !== null),
  );

export const nameLists = (here: Here, named: ReadonlyMap<string, string>): Here => {
  const name = <P extends Seen>(p: P): P => ({
    ...p,
    username: p.guest ? p.username : (named.get(p.playerId) ?? p.username),
    camp: p.camp === null ? null : { ...p.camp, name: named.get(p.camp.playerId) ?? p.camp.name },
  });
  return {
    present: here.present.map(name).toSorted(byName),
    resting: here.resting.map(name),
    gone: here.gone.map(name),
  };
};

export const readHere = (sql: SqlClient.SqlClient) => {
  const candidates = SqlSchema.findAll({
    Request: Schema.Struct({ here: Schema.Int, day: Schema.Int }),
    Result: Latest,
    execute: ({ here, day }) => {
      const silent = (stay: number) =>
        sql`l.left_at IS NULL AND l.heard_at <= ${here} AND l.heard_at >= ${day} AND l.stay = ${stay}`;
      const closed = (stay: number) =>
        sql`l.left_at IS NOT NULL AND l.left_at >= ${day} AND l.heard_at >= ${day} AND l.stay = ${stay}`;
      const closedEarly = (stay: number) =>
        sql`l.left_at < l.heard_at AND l.left_at < ${day} AND l.heard_at >= ${day} AND l.stay = ${stay}`;
      return sql`
        ${newest(sql, sql`l.left_at IS NULL AND l.heard_at > ${here} AND l.heard_at >= ${day}`, "heard", PRESENT_MOST)}
        UNION ALL ${newest(sql, silent(1), "heard", RESTING_MOST)}
        UNION ALL ${newest(sql, silent(0), "heard", RESTING_MOST)}
        UNION ALL ${newest(sql, closed(1), "left", RESTING_MOST)}
        UNION ALL ${newest(sql, closed(0), "left", RESTING_MOST)}
        UNION ALL ${newest(sql, closedEarly(1), "left", RESTING_MOST)}
        UNION ALL ${newest(sql, closedEarly(0), "left", RESTING_MOST)}
      `;
    },
  });
  return (now: number) =>
    candidates({ here: now - PRESENT_FOR_MS, day: now - DAY_MS }).pipe(
      Effect.map((rows) => hereFrom(rows, now)),
      Effect.orDie,
    );
};

const newest = (sql: SqlClient.SqlClient, where: Statement.Fragment, by: "heard" | "left", most: number) => sql`
  SELECT * FROM (
    SELECT l.player_id AS playerId, p.name AS username, l.place, l.camp_owner AS campOwner, o.name AS campOwnerName,
           l.guest, v.source, v.entered_at AS enteredAt, l.heard_at AS heardAt, l.left_at AS leftAt, l.stay
    FROM last_visits AS l JOIN visits AS v ON v.id = l.visit_id
      JOIN players_seen AS p ON p.player_id = l.player_id
      LEFT JOIN players_seen AS o ON o.player_id = l.camp_owner
    WHERE ${where} AND NOT EXISTS (SELECT 1 FROM merges AS m WHERE m.from_id = l.player_id)
    ORDER BY ${sql.literal(by === "heard" ? "l.heard_at" : "l.left_at")} DESC, l.player_id LIMIT ${most}
  )
`;

export const readByPlace = (sql: SqlClient.SqlClient) => {
  const counted = SqlSchema.findAll({
    Request: Schema.Struct({ here: Schema.Int, day: Schema.Int }),
    Result: Schema.Struct({ place: Schema.String, players: Schema.Int }),
    execute: ({ here, day }) => sql`
      SELECT l.place, COUNT(*) AS players FROM last_visits AS l
      WHERE l.left_at IS NULL AND l.heard_at > ${here} AND l.heard_at >= ${day}
        AND NOT EXISTS (SELECT 1 FROM merges AS m WHERE m.from_id = l.player_id)
      GROUP BY l.place
    `,
  });
  return (now: number): Effect.Effect<Readonly<Record<string, number>>> =>
    counted({ here: now - PRESENT_FOR_MS, day: now - DAY_MS }).pipe(
      Effect.map((rows) => Object.fromEntries(rows.map((row) => [row.place, row.players]))),
      Effect.orDie,
    );
};

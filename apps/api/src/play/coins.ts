import { type Balances, type CoinChange, DAY_MS, EARNINGS, type PlayerId, utcDay } from "@sequoia-leaf/core";
import { Context, Effect, Layer, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

const HOUR_MS = 60 * 60 * 1000;

export const WELCOME_COINS = 300;

export const coinKey = (game: string, player: string, born: number, key: string): string =>
  `${game}:${player}:${born === 0 ? key : `${born}:${key}`}`;

export interface CoinEntry {
  readonly amount: number;
  readonly reason: string;
  readonly game: string | null;
  readonly key: string;
  readonly free?: boolean;
}

export type CoinPost = { readonly status: "posted" } | { readonly status: "duplicate" };

export function payable(changes: readonly CoinChange[], balance: number, room: number): number[] | null {
  let after = balance;
  let left = room;
  const amounts: number[] = [];
  for (const change of changes) {
    const amount = change.free === true ? change.amount : Math.min(change.amount, left);
    if (change.free !== true) left -= Math.max(0, amount);
    after += amount;
    if (after < 0) return null;
    amounts.push(amount);
  }
  return amounts;
}

const Balance = Schema.Struct({ balance: Schema.Int });

// Coins, kept as Leaf keeps Leaf: one balance per player, changed only by an entry, each entry keyed by the fact it records so that it is never made twice.
// A trigger applies each entry to its balance, and the balance can never go below zero; entries are never changed or removed.
export class Coins extends Context.Service<
  Coins,
  {
    readonly balance: (playerId: PlayerId) => Effect.Effect<number>;
    readonly open: (playerId: PlayerId, now: number) => Effect.Effect<boolean>;
    readonly post: (playerId: PlayerId, entry: CoinEntry, now: number) => Effect.Effect<CoinPost>;
    readonly posted: (key: string) => Effect.Effect<boolean>;
    readonly room: (playerId: PlayerId, now: number) => Effect.Effect<number>;
    readonly spentOf: (playerId: PlayerId) => Effect.Effect<ReadonlyMap<string, number>>;
    // The version is the newest entry of the player's in each ledger, added: it only grows, as both are append-only and their ids are never used again.
    readonly balances: (playerId: PlayerId) => Effect.Effect<Balances>;
  }
>()("leaf/Coins") {
  static readonly layer = Layer.effect(
    Coins,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const held = (playerId: string) =>
        sql`coalesce((SELECT balance FROM coins WHERE player_id = ${playerId}), ${WELCOME_COINS})`;
      const balance = SqlSchema.findOne({
        Request: Schema.String,
        Result: Balance,
        execute: (playerId) => sql`SELECT ${held(playerId)} AS balance`,
      });
      const posted = SqlSchema.findAll({
        Request: Schema.String,
        Result: Schema.Struct({ id: Schema.Int }),
        execute: (key) => sql`SELECT id FROM coin_entries WHERE key = ${key}`,
      });
      const earned = SqlSchema.findOne({
        Request: Schema.Struct({ playerId: Schema.String, hour: Schema.Int, day: Schema.Int }),
        Result: Schema.Struct({ in_hour: Schema.Int, in_day: Schema.Int }),
        execute: ({ playerId, hour, day }) => sql`
          SELECT coalesce(sum(CASE WHEN at > ${hour} THEN amount END), 0) AS in_hour,
                 coalesce(sum(CASE WHEN at > ${day} THEN amount END), 0) AS in_day
          FROM coin_entries
          WHERE player_id = ${playerId} AND at > ${Math.min(hour, day)} AND amount > 0
            AND game IS NOT NULL AND earned = 1
        `,
      });
      const spentOf = SqlSchema.findAll({
        Request: Schema.String,
        Result: Schema.Struct({ game: Schema.String, spent: Schema.Int }),
        execute: (playerId) => sql`
          SELECT game, -sum(amount) AS spent FROM coin_entries
          WHERE player_id = ${playerId} AND amount < 0 AND game IS NOT NULL
          GROUP BY game ORDER BY game
        `,
      });
      const balances = SqlSchema.findOne({
        Request: Schema.String,
        Result: Schema.Struct({ coins: Schema.Int, leaf: Schema.Int, version: Schema.Int }),
        execute: (playerId) => sql`
          SELECT ${held(playerId)} AS coins,
                 coalesce((SELECT balance FROM accounts WHERE player_id = ${playerId}), 0) AS leaf,
                 coalesce((SELECT max(id) FROM coin_entries WHERE player_id = ${playerId}), 0)
                   + coalesce((SELECT max(id) FROM ledger_entries WHERE player_id = ${playerId}), 0) AS version
        `,
      });
      const insert = (playerId: PlayerId, entry: CoinEntry, now: number) => sql`
        INSERT INTO coin_entries (player_id, amount, reason, game, key, at, earned)
        VALUES (${playerId}, ${entry.amount}, ${entry.reason}, ${entry.game}, ${entry.key}, ${now}, ${entry.free === true ? 0 : 1})
        ON CONFLICT (key) DO NOTHING
        RETURNING id
      `;
      const opening = (playerId: PlayerId, now: number) =>
        Effect.gen(function* () {
          const opened =
            yield* sql`INSERT OR IGNORE INTO coins (player_id, balance) VALUES (${playerId}, 0) RETURNING player_id`;
          if (opened.length === 0) return false;
          yield* insert(
            playerId,
            { amount: WELCOME_COINS, reason: "Welcome to Guild Town", game: null, key: `welcome:${playerId}` },
            now,
          );
          return true;
        });
      return Coins.of({
        balance: (playerId) =>
          balance(playerId).pipe(
            Effect.map((row) => row.balance),
            Effect.orDie,
          ),
        open: (playerId, now) => sql.withTransaction(opening(playerId, now)).pipe(Effect.orDie),
        post: (playerId, entry, now) =>
          sql.withTransaction(Effect.andThen(opening(playerId, now), insert(playerId, entry, now))).pipe(
            Effect.map((rows): CoinPost => (rows.length > 0 ? { status: "posted" } : { status: "duplicate" })),
            Effect.orDie,
          ),
        posted: (key) =>
          posted(key).pipe(
            Effect.map((rows) => rows.length > 0),
            Effect.orDie,
          ),
        room: (playerId, now) =>
          earned({ playerId, hour: now - HOUR_MS, day: utcDay(now) * DAY_MS - 1 }).pipe(
            Effect.map((row) => Math.max(0, Math.min(EARNINGS.hourly - row.in_hour, EARNINGS.daily - row.in_day))),
            Effect.orDie,
          ),
        spentOf: (playerId) =>
          spentOf(playerId).pipe(
            Effect.map((rows) => new Map(rows.map((row) => [row.game, row.spent]))),
            Effect.orDie,
          ),
        balances: (playerId) => balances(playerId).pipe(Effect.orDie),
      });
    }),
  );
}

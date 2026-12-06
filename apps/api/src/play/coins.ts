import { type Balances, type CoinChange, DAY_MS, EARNINGS, type PlayerId, utcDay } from "@sequoia-leaf/core";
import { Context, Effect, Layer, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

/** An hour, the shorter span over which a player's earnings are capped. */
const HOUR_MS = 60 * 60 * 1000;

/** What a new player's Coins open at. */
export const WELCOME_COINS = 300;

/**
 * The key a game's change of Coins is posted under (`CoinEntry.key`): the game, the player, the
 * state's generation (0 for the first, then left out) and the change's own key (`CoinChange.key`, from
 * the state's count of changes), so a change done again, by a retry or another Leaf, is posted once.
 */
export const coinKey = (game: string, player: string, born: number, key: string): string =>
  `${game}:${player}:${born === 0 ? key : `${born}:${key}`}`;

/** A change to a balance: what it is, why, which game's command made it (if any), and the fact it records. */
export interface CoinEntry {
  readonly amount: number;
  readonly reason: string;
  readonly game: string | null;
  readonly key: string;
  /** Not weighed against what the player may earn (`CoinChange.free`): posted with `earned` 0. */
  readonly free?: boolean;
}

/** What posting an entry did. */
export type CoinPost =
  | { readonly status: "posted" }
  /** An entry with the same key was posted before: nothing was changed. */
  | { readonly status: "duplicate" };

/**
 * What each of a command's Coins changes comes to, worked out in order from the balance: one that
 * pays in is cut to what the player may still earn (`room`) unless it is `free`. Null when the
 * balance would go below nothing at any point: the command cannot be paid for.
 */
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

/**
 * Coins, kept as Leaf keeps Leaf: one balance per player, changed only by an entry, each entry keyed
 * by the fact it records so that it is never made twice. A trigger applies each entry to its
 * balance, and the balance can never go below zero; entries are never changed or removed. A
 * player's account opens with `WELCOME_COINS`, as one entry keyed `welcome:<player>`; the welcome is
 * theirs from the first moment, so a player with no account yet holds it (`balance`, `balances`), and
 * their first entry, whether it takes Coins or pays them in, opens the account with it. A database
 * failure is a defect.
 */
export class Coins extends Context.Service<
  Coins,
  {
    /** What the player holds: their account's balance, or the welcome for a player with no account yet. */
    readonly balance: (playerId: PlayerId) => Effect.Effect<number>;
    /**
     * Opens the player's account with the welcome, unless they have one already (opened before, or
     * with Coins brought over). Says whether it opened one now.
     */
    readonly open: (playerId: PlayerId, now: number) => Effect.Effect<boolean>;
    /**
     * Posts one entry, unless its key was posted before; a player with no account yet has it opened
     * with the welcome first. The caller makes sure what they hold (`balance`) covers what it takes.
     */
    readonly post: (playerId: PlayerId, entry: CoinEntry, now: number) => Effect.Effect<CoinPost>;
    /** Whether an entry with this key has been posted. */
    readonly posted: (key: string) => Effect.Effect<boolean>;
    /**
     * How many more Coins the player's play may pay in now: `EARNINGS.hourly` in any hour and
     * `EARNINGS.daily` in a UTC day at most, whatever the games (worked out from the entries of the
     * last day alone). Whatever a game pays in counts, but for what is `free` (Coins given back for
     * something paid for, or paid by Leaf's own clock); the welcome and Coins brought over do not.
     */
    readonly room: (playerId: PlayerId, now: number) => Effect.Effect<number>;
    /** The Coins each game's commands have taken from the player, by game: none for a game that has taken none. */
    readonly spentOf: (playerId: PlayerId) => Effect.Effect<ReadonlyMap<string, number>>;
    /**
     * The player's Coins (`balance`'s reading) and Leaf, as one moment of
     * both ledgers has them, read in one statement and writing nothing; and that moment's version:
     * the newest entry of the player's in each ledger, added, which only grows, as both are
     * append-only and their ids are never used again.
     */
    readonly balances: (playerId: PlayerId) => Effect.Effect<Balances>;
  }
>()("leaf/Coins") {
  static readonly layer = Layer.effect(
    Coins,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      /** What a player holds, the one reading of it: their account's balance, or the welcome with none yet. */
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
      /** Opens the player's account with the welcome, unless they have one: says whether it did. */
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

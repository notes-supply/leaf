/**
 * The land refunds. The first (12-12, the lead): leaf#749 made land rise by what it is worth, not by how many plots are
 * owned, and bare land costs half (leaf#774), so a yard that paid more for its land than those rules charge got the
 * difference back, once (`works_land_refunds`, migration 70, from 1,000 Coins up). The second (13-12, the lead): land stops
 * rising at step 10 of the rise (`RISE.steps`), so a yard is paid, once, what it paid for the land it owns above what that
 * land cost then (`fullLandCost`), less what the first paid it; any sum above nothing, no clawback. What it paid is every plot
 * purchase on the ledger up to the moment it is paid, its own and those of every player merged into it (the refund follows
 * the yard). A plot bought at today's rules adds the same to both, so it nets to nothing. It is worked out and paid the
 * first time the member's page asks for the world, and before a batch of theirs buys a plot or their yard moves
 * (`landRefund`), keyed by the player so it is never paid twice, and kept (`works_flat_land_refunds`, migration 71) with
 * what it paid, 0 for a yard that owed nothing. Settling it settles the first too, at nothing where it never ran, so the
 * first is never worked out again. A merge moves both rows to the player merged into (`moveRefund`). A yard that does not
 * read waits till it reads. The page says what came back once (`refund`, the purse after in the world's header), until its
 * button is pressed (`landRefundTold`).
 *
 * The felling refund (13-12, the lead): a redwood costs no more than the tenth did (`FELLING.risesFor`), so a yard is paid,
 * once, what it paid for felling above what the redwoods it has felled cost now (`fellingCost`); any sum above nothing.
 * What it paid is every felling on the ledger, its own and merged players'. It settles beside the second land refund,
 * at the same moments, keyed by the player (`works_fell_refunds`, migration 77), and is said on the same card.
 *
 * The order clerk's refund (14-12, the lead): the clerk costs no more than tier 8's cheapest research, so a yard that knew
 * it when it got cheaper (`works_clerk_owed`, read from the saves by migration 87) is paid, once, the Star folios it paid
 * above the price now at what the depot pays for them (`F.clerkRefund`). It settles at the same moments, keyed by the
 * player (`works_clerk_refunds`), and is said on the same card. A yard studying the clerk when it got cheaper needs
 * nothing here: read back, what it was given past the new price finishes it and the rest goes into its till.
 *
 * Migration 91 paid back every Sky Islands flight, including the launches. Its receipt follows the member
 * even if they link accounts before seeing the card.
 */
import type { PlayerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { REASON } from "@sequoia-leaf/factory/reasons.ts";
import { Clock, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { Coins } from "../play/coins.ts";
import { GAMES } from "../play/games.ts";
import { PlayStore } from "../play/store.ts";
import { landsOf } from "./land.ts";

/** What the Coins entry of a land refund says. */
export const LAND_REFUND = "Land got cheaper";

/** The key of a player's first land refund: one a player, so it is paid once. */
export const refundKey = (player: PlayerId): string => `works:land-refund:${player}`;

/** The key of a player's second land refund (land stops rising at step 10). */
export const flatRefundKey = (player: PlayerId): string => `works:land-refund-flat:${player}`;

/** A separate receipt for the saving on home land, including yards that settled the earlier refunds. */
export const roomRefundKey = (player: PlayerId): string => `works:land-refund-room:${player}`;

/** What the Coins entry of a felling refund says. */
export const FELL_REFUND = "Felling got cheaper";

/** The key of a player's felling refund: one a player, so it is paid once. */
export const fellRefundKey = (player: PlayerId): string => `works:fell-refund:${player}`;

/** What the Coins entry of the order clerk's refund says. */
export const CLERK_REFUND = "The order clerk got cheaper";

/** The key of a player's clerk refund: one a player, so it is paid once. */
export const clerkRefundKey = (player: PlayerId): string => `works:clerk-refund:${player}`;

/**
 * The ledger reasons of a plot bought: today's, and the one the page posted before Leaf owned the Works (#49, 11-22).
 * The queries below and the index of migration 70 name them as written, so the index serves them.
 */
export const PLOT_REASONS = [REASON.buyPlot, "works_plot"] as const;

/** The ledger reason of a redwood felled. */
export const FELL_REASONS = [REASON.fell] as const;

/**
 * What a yard is owed: what it paid for land, less what an earlier refund paid back, above what the same land costs
 * today; else nothing.
 */
export const owed = (paid: number, back: number, cost: number): number => Math.max(0, paid - back - cost);

/** Only this cut, never a past difference (for example a plot at an outpost since given up). */
export function roomOwed(y: F.Yard, paid: number, back: number): number {
  const full = F.fullLandCost(y);
  const saving = F.homeSaving(y);
  return Math.min(saving, owed(paid, back, full - saving));
}

const Settled = Schema.Struct({ coins: Schema.Int, told: Schema.BooleanFromBit });
/** A settled refund's Coins while its page has yet to say them; 0 once told, or for none. */
const untold = (r: Option.Option<typeof Settled.Type>): number =>
  Option.isSome(r) && !r.value.told ? r.value.coins : 0;
const Paid = Schema.Struct({ paid: Schema.Int, n: Schema.Int });

type Table =
  | "works_land_refunds"
  | "works_flat_land_refunds"
  | "works_room_refunds"
  | "works_fell_refunds"
  | "works_clerk_refunds"
  | "works_outpost_refunds";

/**
 * What a player paid for land (`land`) or for felling on the ledger, their own and every player merged into them, as paid
 * out. The reasons are named as written (`PLOT_REASONS`, `FELL_REASONS`), so migration 70's index serves the land's.
 */
const paidFor = (sql: SqlClient.SqlClient, player: PlayerId, what: "land" | "felling") =>
  SqlSchema.findAll({
    Request: Schema.String,
    Result: Paid,
    execute: (id) => sql`
      WITH RECURSIVE held(id) AS (
        SELECT ${id} UNION SELECT m.from_id FROM merges m JOIN held ON m.into_id = held.id
      )
      SELECT coalesce(-sum(amount), 0) AS paid, count(*) AS n FROM coin_entries
      WHERE player_id IN (SELECT id FROM held) AND ${
        what === "land" ? sql`reason IN ('A plot for the Works', 'works_plot')` : sql`reason = 'Felled in the Works'`
      }
    `,
  })(player).pipe(
    Effect.orDie,
    Effect.map(([r]) => r ?? { paid: 0, n: 0 }),
  );

/** A player's yard as stored, read; none where it is not there or does not read yet. */
const yardOf = (player: PlayerId) =>
  Effect.gen(function* () {
    const store = yield* PlayStore;
    const stored = yield* store.read(player, GAMES.works.id);
    if (Option.isNone(stored)) return null;
    const text = stored.value.state;
    return F.decode(text, landsOf(text, yield* store.lands(F.landsNamed(text))));
  });

/**
 * A player's land refunds and felling refund, worked out and paid now where they have not been (from their yard and the
 * ledger as they stand); and, while their page has yet to say one, the Coins it has to say (`{ refund }`; `flat` where
 * the second land refund paid some, `felled` where the felling refund did). Nothing is worked out for a player who
 * bought no land and felled nothing, or whose yard does not read yet (worked out at a later ask).
 */
export const landRefund = (player: PlayerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const coins = yield* Coins;
    const rowOf = (table: Table) =>
      SqlSchema.findOneOption({
        Request: Schema.String,
        Result: Settled,
        execute: (id) => sql`SELECT coins, told_at IS NOT NULL AS told FROM ${sql(table)} WHERE player_id = ${id}`,
      });
    const firstOf = rowOf("works_land_refunds");
    const flatOf = rowOf("works_flat_land_refunds");
    const roomOf = rowOf("works_room_refunds");
    const fellOf = rowOf("works_fell_refunds");
    const clerkOf = rowOf("works_clerk_refunds");
    // Paid at the change of price from the old receipts, including gates since given up.
    const outpostsOf = rowOf("works_outpost_refunds");
    const owesClerk = SqlSchema.findOneOption({
      Request: Schema.String,
      Result: Schema.Struct({ player_id: Schema.String }),
      execute: (id) => sql`SELECT player_id FROM works_clerk_owed WHERE player_id = ${id}`,
    });
    const now = yield* Clock.currentTimeMillis;
    // Settle both prices in the same transaction. An old receipt pays nothing again.
    if (Option.isNone(yield* roomOf(player).pipe(Effect.orDie))) {
      const bought = yield* paidFor(sql, player, "land");
      const yard = bought.n === 0 ? null : yield* yardOf(player);
      if (yard !== null) {
        const cost = F.fullLandCost(yard);
        yield* sql
          .withTransaction(
            Effect.gen(function* () {
              if (Option.isSome(yield* roomOf(player))) return;
              const first = yield* firstOf(player);
              const flat = yield* flatOf(player);
              const prior = Option.isSome(first) ? first.value.coins : 0;
              const second = Option.isSome(flat) ? flat.value.coins : owed(bought.paid, prior, cost);
              if (Option.isNone(flat)) {
                if (second > 0)
                  yield* coins.post(
                    player,
                    {
                      amount: second,
                      reason: LAND_REFUND,
                      game: GAMES.works.id,
                      key: flatRefundKey(player),
                      free: true,
                    },
                    now,
                  );
                yield* sql`INSERT INTO works_flat_land_refunds (player_id, coins, at) VALUES (${player}, ${second}, ${now})`;
                if (Option.isNone(first))
                  yield* sql`INSERT INTO works_land_refunds (player_id, coins, at, told_at) VALUES (${player}, 0, ${now}, ${now})`;
              }
              const amount = roomOwed(yard, bought.paid, prior + second);
              if (amount > 0)
                yield* coins.post(
                  player,
                  {
                    amount,
                    reason: LAND_REFUND,
                    game: GAMES.works.id,
                    key: roomRefundKey(player),
                    free: true,
                  },
                  now,
                );
              yield* sql`INSERT INTO works_room_refunds (player_id, coins, at) VALUES (${player}, ${amount}, ${now})`;
            }),
          )
          .pipe(Effect.orDie);
      }
    }
    // The felling refund, the same way.
    if (Option.isNone(yield* fellOf(player).pipe(Effect.orDie))) {
      const felled = yield* paidFor(sql, player, "felling");
      const yard = felled.n === 0 ? null : yield* yardOf(player);
      if (yard !== null) {
        const cost = F.fellingCost(yard);
        yield* sql
          .withTransaction(
            Effect.gen(function* () {
              if (Option.isSome(yield* fellOf(player))) return;
              const amount = owed(felled.paid, 0, cost);
              if (amount > 0)
                yield* coins.post(
                  player,
                  { amount, reason: FELL_REFUND, game: GAMES.works.id, key: fellRefundKey(player), free: true },
                  now,
                );
              yield* sql`INSERT INTO works_fell_refunds (player_id, coins, at) VALUES (${player}, ${amount}, ${now})`;
            }),
          )
          .pipe(Effect.orDie);
      }
    }
    // The clerk's refund, the same way, for a yard that knew the clerk when it got cheaper.
    if (
      Option.isNone(yield* clerkOf(player).pipe(Effect.orDie)) &&
      Option.isSome(yield* owesClerk(player).pipe(Effect.orDie))
    ) {
      const yard = yield* yardOf(player);
      if (yard !== null)
        yield* sql
          .withTransaction(
            Effect.gen(function* () {
              if (Option.isSome(yield* clerkOf(player))) return;
              const amount = F.clerkRefund(yard);
              if (amount > 0)
                yield* coins.post(
                  player,
                  { amount, reason: CLERK_REFUND, game: GAMES.works.id, key: clerkRefundKey(player), free: true },
                  now,
                );
              yield* sql`INSERT INTO works_clerk_refunds (player_id, coins, at) VALUES (${player}, ${amount}, ${now})`;
            }),
          )
          .pipe(Effect.orDie);
    }
    // What the page has yet to say: the Coins of each refund paid and not told, added up.
    return yield* Effect.gen(function* () {
      const [first, flat, room, fell, clerk, outposts] = [
        untold(yield* firstOf(player)),
        untold(yield* flatOf(player)),
        untold(yield* roomOf(player)),
        untold(yield* fellOf(player)),
        untold(yield* clerkOf(player)),
        untold(yield* outpostsOf(player)),
      ];
      const sky = yield* SqlSchema.findOne({
        Request: Schema.String,
        Result: Schema.Struct({ coins: Schema.Int, launches: Schema.Int }),
        execute: (id) => sql`
          SELECT coalesce(sum(e.amount), 0) AS coins, coalesce(sum(r.launches), 0) AS launches
          FROM works_sky_refunds r JOIN coin_entries e ON e.key = r.entry
          WHERE r.player_id = ${id} AND r.told_at IS NULL
        `,
      })(player);
      const coins = first + flat + room + fell + clerk + outposts + sky.coins;
      return coins === 0
        ? {}
        : {
            refund: {
              coins,
              ...(sky.coins > 0 ? { sky } : {}),
              ...(flat > 0 ? { flat: true } : {}),
              ...(room > 0 ? { room: true } : {}),
              ...(fell > 0 ? { felled: true } : {}),
              ...(clerk > 0 ? { clerk: true } : {}),
              ...(outposts > 0 ? { outposts: true } : {}),
            },
          };
    }).pipe(Effect.orDie);
  });

/** The player's page said their Works refunds: not said again. Whether there was one to say. */
export const landRefundTold = (player: PlayerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const now = yield* Clock.currentTimeMillis;
    const first = yield* sql`
      UPDATE works_land_refunds SET told_at = ${now}
      WHERE player_id = ${player} AND told_at IS NULL AND coins > 0
      RETURNING player_id
    `.pipe(Effect.orDie);
    const flat = yield* sql`
      UPDATE works_flat_land_refunds SET told_at = ${now}
      WHERE player_id = ${player} AND told_at IS NULL AND coins > 0
      RETURNING player_id
    `.pipe(Effect.orDie);
    const room = yield* sql`
      UPDATE works_room_refunds SET told_at = ${now}
      WHERE player_id = ${player} AND told_at IS NULL AND coins > 0
      RETURNING player_id
    `.pipe(Effect.orDie);
    const fell = yield* sql`
      UPDATE works_fell_refunds SET told_at = ${now}
      WHERE player_id = ${player} AND told_at IS NULL AND coins > 0
      RETURNING player_id
    `.pipe(Effect.orDie);
    const clerk = yield* sql`
      UPDATE works_clerk_refunds SET told_at = ${now}
      WHERE player_id = ${player} AND told_at IS NULL AND coins > 0
      RETURNING player_id
    `.pipe(Effect.orDie);
    const outposts = yield* sql`
      UPDATE works_outpost_refunds SET told_at = ${now}
      WHERE player_id = ${player} AND told_at IS NULL
      RETURNING player_id
    `.pipe(Effect.orDie);
    const sky = yield* sql`
      UPDATE works_sky_refunds SET told_at = ${now}
      WHERE player_id = ${player} AND told_at IS NULL
      RETURNING player_id
    `.pipe(Effect.orDie);
    return {
      told: first.length + flat.length + room.length + fell.length + clerk.length + outposts.length + sky.length > 0,
    };
  });

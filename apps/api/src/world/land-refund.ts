/**
 * The one-time land refund (12-12, the lead): leaf#749 made land rise by what it is worth, not by how many plots are owned,
 * and bare land costs half (leaf#774), so a yard that paid more for the land it owns than today's rules charge for the
 * same land gets the difference back in Coins, once. What it paid is every plot purchase on the ledger up to the moment it
 * is paid, its own and those of every player merged into it (the refund follows the yard); what the land costs today is
 * `landCost`. A plot bought at today's rules adds the same to both, so it nets to nothing. It is worked out
 * and paid the first time the member's page asks for the world (`landRefund`), keyed by the player so it is never paid
 * twice, and kept (`works_land_refunds`, migration 70) with what it paid, 0 for a yard that owed nothing; a merge moves
 * that row to the player merged into (`moveRefund`), so it is settled once. The page says it once (`refund`, the purse
 * after in the world's header), until its button is pressed (`landRefundTold`).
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

/** What the Coins entry of the refund says. */
export const LAND_REFUND = "Land got cheaper";

/** The key of a player's land refund: one a player, so it is paid once. */
export const refundKey = (player: PlayerId): string => `works:land-refund:${player}`;

/**
 * The ledger reasons of a plot bought: today's, and the one the page posted before Leaf owned the Works (#49, 11-22).
 * The queries below and the index of migration 70 name them as written, so the index serves them.
 */
export const PLOT_REASONS = [REASON.buyPlot, "works_plot"] as const;

/**
 * Less than this is rounding alone: each plot that rises is priced in whole thousands, so two orders of buying the same
 * land can differ by under 1,000 Coins a plot. Below it, nothing is owed.
 */
export const LEAST_REFUND = 1000;

/** What a yard is owed: what it paid for land above what the same land costs today, from `LEAST_REFUND` up; else nothing. */
export const owed = (paid: number, cost: number): number => (paid - cost >= LEAST_REFUND ? paid - cost : 0);

const Settled = Schema.Struct({ coins: Schema.Int, told: Schema.BooleanFromBit });
const Paid = Schema.Struct({ paid: Schema.Int, n: Schema.Int });

/**
 * A player's land refund, worked out and paid now if it has not been (from their yard and the ledger as they stand); and,
 * until their page has said it, its Coins for the page to say (`{ refund }`). Nothing for a player who bought no land, who owed nothing, or whose yard does not read yet (worked out at a later ask).
 */
export const landRefund = (player: PlayerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const coins = yield* Coins;
    const settledOf = SqlSchema.findOneOption({
      Request: Schema.String,
      Result: Settled,
      execute: (id) => sql`SELECT coins, told_at IS NOT NULL AS told FROM works_land_refunds WHERE player_id = ${id}`,
    });
    const said = (settled: typeof Settled.Type) =>
      settled.coins === 0 || settled.told ? {} : { refund: { coins: settled.coins } };
    const settled = yield* settledOf(player).pipe(Effect.orDie);
    if (Option.isSome(settled)) return said(settled.value);
    // Its own plot purchases and those of every player merged into it, followed back.
    const [bought] = yield* SqlSchema.findAll({
      Request: Schema.String,
      Result: Paid,
      execute: (id) => sql`
        WITH RECURSIVE held(id) AS (
          SELECT ${id} UNION SELECT m.from_id FROM merges m JOIN held ON m.into_id = held.id
        )
        SELECT coalesce(-sum(amount), 0) AS paid, count(*) AS n FROM coin_entries
        WHERE player_id IN (SELECT id FROM held) AND reason IN ('A plot for the Works', 'works_plot')
      `,
    })(player).pipe(Effect.orDie);
    if (bought === undefined || bought.n === 0) return {};
    const store = yield* PlayStore;
    const stored = yield* store.read(player, GAMES.works.id);
    if (Option.isNone(stored)) return {};
    const text = stored.value.state;
    const yard = F.decode(text, landsOf(text, yield* store.lands(F.landsNamed(text))));
    if (yard === null) return {};
    const amount = owed(bought.paid, F.landCost(yard));
    const now = yield* Clock.currentTimeMillis;
    // Two asks at once both work it out: the first to settle it pays, and the other says what that one paid.
    const kept = yield* sql
      .withTransaction(
        Effect.gen(function* () {
          const before = yield* settledOf(player);
          if (Option.isSome(before)) return before.value;
          if (amount > 0)
            yield* coins.post(
              player,
              { amount, reason: LAND_REFUND, game: GAMES.works.id, key: refundKey(player), free: true },
              now,
            );
          yield* sql`INSERT INTO works_land_refunds (player_id, coins, at) VALUES (${player}, ${amount}, ${now})`;
          return { coins: amount, told: false };
        }),
      )
      .pipe(Effect.orDie);
    return said(kept);
  });

/** The player's page said their land refund: not said again. Whether there was one to say. */
export const landRefundTold = (player: PlayerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const now = yield* Clock.currentTimeMillis;
    const rows = yield* sql`
      UPDATE works_land_refunds SET told_at = ${now}
      WHERE player_id = ${player} AND told_at IS NULL AND coins > 0
      RETURNING player_id
    `.pipe(Effect.orDie);
    return { told: rows.length > 0 };
  });

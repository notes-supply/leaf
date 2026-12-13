/**
 * The land refunds. The first (12-12, the lead): leaf#749 made land rise by what it is worth, not by how many plots are
 * owned, and bare land costs half (leaf#774), so a yard that paid more for its land than those rules charge got the
 * difference back, once (`works_land_refunds`, migration 70, from 1,000 Coins up). The second (13-12, the lead): land stops
 * rising at step 10 of the rise (`RISE.steps`), so a yard is paid, once, what it paid for the land it owns above what that
 * land costs now (`landCost`), less what the first paid it; any sum above nothing, no clawback. What it paid is every plot
 * purchase on the ledger up to the moment it is paid, its own and those of every player merged into it (the refund follows
 * the yard). A plot bought at today's rules adds the same to both, so it nets to nothing. It is worked out and paid the
 * first time the member's page asks for the world, and before a batch of theirs buys a plot or their yard moves
 * (`landRefund`), keyed by the player so it is never paid twice, and kept (`works_flat_land_refunds`, migration 71) with
 * what it paid, 0 for a yard that owed nothing. Settling it settles the first too, at nothing where it never ran, so the
 * first is never worked out again. A merge moves both rows to the player merged into (`moveRefund`). A yard that does not
 * read waits till it reads. The page says what came back once (`refund`, the purse after in the world's header), until its
 * button is pressed (`landRefundTold`).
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

/**
 * The ledger reasons of a plot bought: today's, and the one the page posted before Leaf owned the Works (#49, 11-22).
 * The queries below and the index of migration 70 name them as written, so the index serves them.
 */
export const PLOT_REASONS = [REASON.buyPlot, "works_plot"] as const;

/**
 * What a yard is owed: what it paid for land, less what an earlier refund paid back, above what the same land costs
 * today; else nothing.
 */
export const owed = (paid: number, back: number, cost: number): number => Math.max(0, paid - back - cost);

const Settled = Schema.Struct({ coins: Schema.Int, told: Schema.BooleanFromBit });
/** A settled refund's Coins while its page has yet to say them; 0 once told, or for none. */
const untold = (r: Option.Option<typeof Settled.Type>): number =>
  Option.isSome(r) && !r.value.told ? r.value.coins : 0;
const Paid = Schema.Struct({ paid: Schema.Int, n: Schema.Int });

/**
 * A player's land refund, worked out and paid now if it has not been (from their yard and the ledger as they stand); and,
 * while their page has yet to say one, the Coins it has to say (`{ refund }`; `flat` where the second paid them). Nothing
 * for a player who bought no land or whose yard does not read yet (worked out at a later ask).
 */
export const landRefund = (player: PlayerId) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const coins = yield* Coins;
    const rowOf = (table: "works_land_refunds" | "works_flat_land_refunds") =>
      SqlSchema.findOneOption({
        Request: Schema.String,
        Result: Settled,
        execute: (id) => sql`SELECT coins, told_at IS NOT NULL AS told FROM ${sql(table)} WHERE player_id = ${id}`,
      });
    const firstOf = rowOf("works_land_refunds");
    const flatOf = rowOf("works_flat_land_refunds");
    /** What the page has yet to say: the Coins of each refund paid and not told, added up. */
    const said = Effect.gen(function* () {
      const [first, flat] = [untold(yield* firstOf(player)), untold(yield* flatOf(player))];
      return first + flat === 0 ? {} : { refund: { coins: first + flat, ...(flat > 0 ? { flat: true } : {}) } };
    }).pipe(Effect.orDie);
    if (Option.isSome(yield* flatOf(player).pipe(Effect.orDie))) return yield* said;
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
    if (bought === undefined || bought.n === 0) return yield* said;
    const store = yield* PlayStore;
    const stored = yield* store.read(player, GAMES.works.id);
    if (Option.isNone(stored)) return yield* said;
    const text = stored.value.state;
    const yard = F.decode(text, landsOf(text, yield* store.lands(F.landsNamed(text))));
    if (yard === null) return yield* said;
    const cost = F.landCost(yard);
    const now = yield* Clock.currentTimeMillis;
    // Two asks at once both work it out: the first to settle it pays, and the other says what that one paid.
    yield* sql
      .withTransaction(
        Effect.gen(function* () {
          if (Option.isSome(yield* flatOf(player))) return;
          const first = yield* firstOf(player);
          const amount = owed(bought.paid, Option.isSome(first) ? first.value.coins : 0, cost);
          if (amount > 0)
            yield* coins.post(
              player,
              { amount, reason: LAND_REFUND, game: GAMES.works.id, key: flatRefundKey(player), free: true },
              now,
            );
          yield* sql`INSERT INTO works_flat_land_refunds (player_id, coins, at) VALUES (${player}, ${amount}, ${now})`;
          // The first refund, never run for this player, is settled at nothing: it is never worked out again.
          if (Option.isNone(first))
            yield* sql`INSERT INTO works_land_refunds (player_id, coins, at, told_at) VALUES (${player}, 0, ${now}, ${now})`;
        }),
      )
      .pipe(Effect.orDie);
    return yield* said;
  });

/** The player's page said their land refunds: not said again. Whether there was one to say. */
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
    return { told: first.length + flat.length > 0 };
  });

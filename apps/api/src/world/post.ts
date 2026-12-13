/**
 * Post runs (the towns' post, `@sequoia-leaf/core` `POST`): a member with a Works home rides from a town's square with
 * the passenger of run `n` (`POST_RUNS` a square, each member's own, in order, no reset), to the town it is addressed to
 * (`postTo`), and delivers at the right box there (`postBox`) for `POST_PAY` Coins. Everything is on Leaf's clock: a ride
 * starts when Leaf hears it, as a trap's ride from the origin's square to the destination's on the world's graph
 * (`go`), and may be delivered only once that ride is over, however long the page has been away or the world has grown
 * since (`arrives_at`, kept). One ride at a time a member (a unique index); a run is ridden once and paid once, its Coins
 * entry keyed by the member, the origin and the run (`postKey`). Nothing a page says of time is read; no yard changes.
 */
import { type PlayerId, POST_PAY, POST_RUNS, postBox, postTo } from "@sequoia-leaf/core";
import { go, seconds } from "@sequoia-leaf/world/ride";
import { Context, Effect, Layer, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { Coins } from "../play/coins.ts";
import { WorldClaims } from "./claims.ts";
import { TownOrders } from "./orders.ts";
import { WorldRegions } from "./regions.ts";
import { marketStop } from "./rides.ts";

/** What the Coins entry of a delivered run says. */
export const POST_REASON = "A post run delivered";

/** The key of a member's run `n` from town `origin`: one payment a run, whatever is sent again. */
export const postKey = (player: PlayerId, origin: number, n: number): string => `works:post:${player}:${origin}:${n}`;

/** Why a post command was refused (400): stale, out of order, early or not one. */
export type PostCode =
  | "no_home"
  | "no_such_town"
  | "not_next"
  | "all_done"
  | "wrong_town"
  | "riding"
  | "not_riding"
  | "early"
  | "wrong_box"
  | "no_way";

/** A member's post as the towns' answer carries it: runs they delivered from each town, runs every member delivered into each town, and the ride under way (ms left on Leaf's clock). */
export interface PostShown {
  readonly sent: readonly number[];
  readonly received: readonly number[];
  readonly riding: { readonly from: number; readonly to: number; readonly n: number; readonly ms: number } | null;
}

const Run = Schema.Struct({
  owner: Schema.String,
  origin: Schema.Int,
  n: Schema.Int,
  dest: Schema.Int,
  arrivesAt: Schema.Int,
  delivered: Schema.BooleanFromBit,
});
const Received = Schema.Struct({ town: Schema.Int, received: Schema.Int });

export class PostRuns extends Context.Service<
  PostRuns,
  {
    /** A member's post, as of `now`. */
    readonly shown: (player: PlayerId, now: number) => Effect.Effect<PostShown>;
    /** Starts run `n` from `from` to `to` (box 0): the post after, or why not. */
    readonly ride: (
      player: PlayerId,
      from: number,
      to: number,
      n: number,
      box: number,
      now: number,
    ) => Effect.Effect<{ readonly post: PostShown; readonly paid: number } | { readonly refused: PostCode }>;
    /** Delivers the ride under way, run `n` from `from` to `to`, at box `box`: the post after and what it paid, or why not. */
    readonly deliver: (
      player: PlayerId,
      from: number,
      to: number,
      n: number,
      box: number,
      now: number,
    ) => Effect.Effect<
      { readonly post: PostShown; readonly paid: number; readonly marks: number } | { readonly refused: PostCode }
    >;
  }
>()("leaf/PostRuns") {
  static readonly layer = Layer.effect(
    PostRuns,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const coins = yield* Coins;
      const regions = yield* WorldRegions;
      const claims = yield* WorldClaims;
      const orders = yield* TownOrders;
      // Like past land purchases, runs stay under the id that made them. Read through account links,
      // including earlier links. A delivered letter wins over another copy still riding. Distinct rides
      // already on the road before linking can be finished in arrival order, one at a time.
      const runsOf = SqlSchema.findAll({
        Request: Schema.String,
        Result: Run,
        execute: (player) => sql`
          WITH RECURSIVE held(id) AS (
            SELECT ${player} UNION SELECT m.from_id FROM merges m JOIN held ON m.into_id = held.id
          ), letters AS (
            SELECT player_id AS owner, origin, n, dest, arrives_at AS arrivesAt, delivered_at IS NOT NULL AS delivered,
              row_number() OVER (
                PARTITION BY origin, n ORDER BY delivered_at IS NULL, arrives_at, player_id
              ) AS copy
            FROM post_runs WHERE player_id IN (SELECT id FROM held) AND covered_at IS NULL
          )
          SELECT owner, origin, n, dest, arrivesAt, delivered FROM letters
          WHERE copy = 1 ORDER BY arrivesAt, origin, n
        `,
      });
      const receivedAll = SqlSchema.findAll({
        Request: Schema.Void,
        Result: Received,
        execute: () => sql`SELECT town, received FROM post_received`,
      });
      const towns = () => regions.now()?.world.towns ?? [];

      const shown = (player: PlayerId, now: number) =>
        Effect.gen(function* () {
          const count = towns().length;
          const runs = yield* runsOf(player);
          const sent = Array.from({ length: count }, () => 0);
          for (const r of runs) if (r.delivered && r.origin < count) sent[r.origin] = (sent[r.origin] ?? 0) + 1;
          const received = Array.from({ length: count }, () => 0);
          for (const r of yield* receivedAll(undefined)) if (r.town < count) received[r.town] = r.received;
          const on = runs.find((r) => !r.delivered);
          return {
            sent,
            received,
            riding:
              on === undefined ? null : { from: on.origin, to: on.dest, n: on.n, ms: Math.max(0, on.arrivesAt - now) },
          } satisfies PostShown;
        }).pipe(Effect.orDie);

      const ride = (player: PlayerId, from: number, to: number, n: number, box: number, now: number) =>
        Effect.gen(function* () {
          const country = regions.now();
          const all = country?.world.towns ?? [];
          const [origin, dest] = [all[from], all[to]];
          if ((yield* claims.mine(player)) === null) return { refused: "no_home" as const };
          if (country === null || origin === undefined || dest === undefined || box !== 0)
            return { refused: "no_such_town" as const };
          if (n > POST_RUNS) return { refused: "all_done" as const };
          if (to !== postTo(from, n, all.length)) return { refused: "wrong_town" as const };
          // The trap's ride from the origin's square to the destination's, on the world's graph: how long, on Leaf's clock.
          let ms = NaN;
          try {
            ms = Math.ceil(seconds(country.world, go(country.world, origin.node, dest.node, 0)) * 1000);
          } catch {
            ms = NaN;
          }
          if (!Number.isFinite(ms)) return { refused: "no_way" as const };
          const done = yield* sql.withTransaction(
            Effect.gen(function* () {
              const runs = yield* runsOf(player);
              if (runs.some((r) => !r.delivered)) return "riding" as const;
              // In order: run n is the one after every run of this square ridden before.
              if (n !== runs.filter((r) => r.origin === from).length + 1) return "not_next" as const;
              // No distinct letter remains on the road. An open row here can only be a spare
              // copy of a delivery already counted on a linked account. Keep its original times.
              if (runs.some((r) => r.owner !== player)) {
                yield* sql`
                  UPDATE post_runs SET covered_at = ${now}
                  WHERE player_id = ${player} AND delivered_at IS NULL AND covered_at IS NULL
                `;
              }
              yield* sql`
                INSERT INTO post_runs (player_id, origin, n, dest, started_at, arrives_at)
                VALUES (${player}, ${from}, ${n}, ${to}, ${now}, ${now + ms})
              `;
              return "riding_now" as const;
            }),
          );
          if (done !== "riding_now") return { refused: done };
          return { post: yield* shown(player, now), paid: 0 };
        }).pipe(Effect.orDie);

      const deliver = (player: PlayerId, from: number, to: number, n: number, box: number, now: number) =>
        Effect.gen(function* () {
          const done = yield* sql.withTransaction(
            Effect.gen(function* () {
              if ((yield* claims.mine(player)) === null) return { code: "no_home" as const };
              const on = (yield* runsOf(player)).find((r) => !r.delivered);
              if (on === undefined || on.origin !== from || on.n !== n) return { code: "not_riding" as const };
              if (on.dest !== to) return { code: "wrong_town" as const };
              if (now < on.arrivesAt) return { code: "early" as const };
              if (box !== postBox(from, n)) return { code: "wrong_box" as const };
              const posted = yield* coins.post(
                player,
                { amount: POST_PAY, reason: POST_REASON, game: "works", key: postKey(player, from, n), free: true },
                now,
              );
              const paid = posted.status === "posted" ? POST_PAY : 0;
              yield* sql`
                UPDATE post_runs SET delivered_at = ${now}, paid = ${paid}
                WHERE player_id = ${on.owner} AND origin = ${from} AND n = ${n} AND delivered_at IS NULL
              `;
              yield* sql`
                INSERT INTO post_received (town, received) VALUES (${to}, 1)
                ON CONFLICT (town) DO UPDATE SET received = received + 1
              `;
              yield* marketStop(sql, player, to, now);
              // Stamp this letter's own total before another cart or letter can open the next shop.
              return { paid, marks: yield* orders.marks(to) };
            }),
          );
          if ("code" in done) return { refused: done.code };
          return { post: yield* shown(player, now), ...done };
        }).pipe(Effect.orDie);

      return PostRuns.of({ shown, ride, deliver });
    }),
  );
}

import { type Leaf, type PlayerId, type RequestKind, REQUESTS } from "@sequoia-leaf/core";
import { Context, Effect, Layer, Option } from "effect";
import { SqlClient } from "effect/sql";

import { Ledger } from "../ledger/store.ts";

export type Bought =
  | { readonly status: "paid"; readonly balance: number }
  | {
      readonly status: "refused";
      readonly reason: "insufficient_leaf" | "key_in_use" | "purchase_cancelled";
    };

export type Cancelled = { readonly status: "refunded" | "cancelled" };

// No purchase's key can make another purchase's refund key, or the other way about: every spend key starts `purchase:` and every refund key `purchase-refund:`.
const spendKey = (key: string) => `purchase:${key}`;
const refundKey = (key: string) => `purchase-refund:${key}`;

// A cancel refunds a paid purchase, and keeps a key not paid yet from ever being paid, so the backend can give up on a purchase whose answer it never heard and know it was not charged.
export class Purchases extends Context.Service<
  Purchases,
  {
    readonly buy: (
      key: string,
      playerId: PlayerId,
      kind: RequestKind,
      price: Leaf,
      now: number,
    ) => Effect.Effect<Bought>;
    readonly cancel: (key: string, now: number) => Effect.Effect<Cancelled>;
  }
>()("leaf/Purchases") {
  static readonly layer = Layer.effect(
    Purchases,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const ledger = yield* Ledger;

      const isCancelled = (key: string) =>
        sql`SELECT 1 FROM cancelled_purchases WHERE key = ${key}`.pipe(Effect.map((rows) => rows.length > 0));

      return Purchases.of({
        buy: (key, playerId, kind, price, now) =>
          sql
            .withTransaction(
              Effect.gen(function* () {
                if (yield* isCancelled(key)) {
                  return { status: "refused", reason: "purchase_cancelled" } satisfies Bought;
                }
                const posted = yield* ledger.post(
                  {
                    kind: "spend",
                    playerId,
                    amount: price,
                    sink: "request",
                    idempotencyKey: spendKey(key),
                    memo: REQUESTS[kind],
                  },
                  now,
                );
                if (posted.status === "rejected") {
                  return {
                    status: "refused",
                    reason: posted.reason === "insufficient_leaf" ? "insufficient_leaf" : "key_in_use",
                  } satisfies Bought;
                }
                if (posted.status === "duplicate" && posted.entry.memo !== REQUESTS[kind]) {
                  return { status: "refused", reason: "key_in_use" } satisfies Bought;
                }
                return { status: "paid", balance: (yield* ledger.account(playerId)).balance } satisfies Bought;
              }),
            )
            .pipe(Effect.orDie),

        cancel: (key, now) =>
          sql
            .withTransaction(
              Effect.gen(function* () {
                const spend = yield* ledger.entry(spendKey(key));
                if (Option.isSome(spend)) {
                  if (spend.value.kind !== "spend" || spend.value.origin !== "request") {
                    return yield* Effect.die(new Error(`The ledger entry of purchase ${key} is not a request bought`));
                  }
                  // Posting the refund again, or after it was posted, changes nothing.
                  const refunded = yield* ledger.post(
                    {
                      kind: "reversal",
                      playerId: spend.value.playerId,
                      reverses: spend.value,
                      idempotencyKey: refundKey(key),
                    },
                    now,
                  );
                  if (refunded.status === "rejected") {
                    return yield* Effect.die(
                      new Error(`The refund of purchase ${key} was refused: ${refunded.reason}`),
                    );
                  }
                }
                yield* sql`INSERT INTO cancelled_purchases (key, cancelled_at) VALUES (${key}, ${now}) ON CONFLICT (key) DO NOTHING`;
                return { status: Option.isSome(spend) ? "refunded" : "cancelled" } satisfies Cancelled;
              }),
            )
            .pipe(Effect.orDie),
      });
    }),
  );
}

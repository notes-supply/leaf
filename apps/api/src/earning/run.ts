import { DEFAULT_RULES } from "@sequoia-leaf/core";
import { Clock, Context, Effect, Layer, Semaphore } from "effect";
import type { HttpClient } from "effect/http";
import { SqlClient } from "effect/sql";

import { readCredits } from "../backend/credits.ts";
import { paidToPrimary } from "../backend/payees.ts";
import { AppConfig } from "../config.ts";
import type { Events } from "../events/store.ts";
import type { FeedError } from "../feeds.ts";
import type { Ledger } from "../ledger/store.ts";
import type { Logins } from "../players/logins.ts";
import type { Quests } from "../quests/store.ts";
import { syncCredits, type SyncMode, type SyncResult } from "./sync.ts";

const ON_DEMAND_INTERVAL_MS = 15_000;

const syncOnce = Effect.fnUntraced(function* (mode: SyncMode) {
  const { backendUrl, backendToken } = yield* AppConfig;
  if (backendToken === undefined) {
    return undefined;
  }
  const backend = { baseUrl: backendUrl, token: backendToken };
  return yield* syncCredits(
    (from, to) => paidToPrimary(backend, readCredits(backend, from, to)),
    DEFAULT_RULES,
    yield* Clock.currentTimeMillis,
    mode,
  );
});

const onDemand = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const now = yield* Clock.currentTimeMillis;
  const claim = yield* sql`
    UPDATE sync_state SET on_demand_at = ${now}
    WHERE name = 'credits' AND on_demand_at <= ${now - ON_DEMAND_INTERVAL_MS}
    RETURNING name
  `;
  if (claim.length > 0) {
    yield* syncOnce("recent");
  }
}).pipe(Effect.catchCause((cause) => Effect.logError("The on-demand credit sync failed", cause)));

type Needs = AppConfig | SqlClient.SqlClient | HttpClient.HttpClient | Ledger | Quests | Events | Logins;

// The credit sync and what must not happen in the middle of one, one at a time in this Leaf.
export class Credits extends Context.Service<
  Credits,
  {
    readonly sync: (mode: SyncMode) => Effect.Effect<SyncResult | undefined, FeedError>;
    readonly fresh: <A, E, R>(then: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;
  }
>()("leaf/Credits") {
  static readonly layer = Layer.effect(
    Credits,
    Effect.gen(function* () {
      const needs = yield* Effect.context<Needs>();
      const line = yield* Semaphore.make(1);
      return {
        sync: (mode) => line.withPermit(syncOnce(mode).pipe(Effect.provideContext(needs))),
        fresh: (then) => line.withPermit(onDemand.pipe(Effect.provideContext(needs), Effect.andThen(then))),
      };
    }),
  );
}

export const runCreditSync = (mode: SyncMode) => Credits.use((credits) => credits.sync(mode));

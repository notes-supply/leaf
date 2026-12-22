import { draftEntry, type EventAward, eventPayments, MAX_EVENT_LEAF, ownPlayer } from "@sequoia-leaf/core";
import { Clock, Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";

import { paidToPrimary } from "./backend/payees.ts";
import { AppConfig } from "./config.ts";
import { Events } from "./events/store.ts";
import { readFeed } from "./feeds.ts";
import { Ledger } from "./ledger/store.ts";
import { Logins } from "./players/logins.ts";
import { MinecraftUuid } from "./wire.ts";

const Award = Schema.Struct({
  awardId: Schema.NonEmptyString,
  playerUuid: MinecraftUuid,
  leaf: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: MAX_EVENT_LEAF })),
  event: Schema.NonEmptyString,
  eventName: Schema.NonEmptyString,
  milestone: Schema.String,
  at: Schema.Int,
});

const AwardFeed = Schema.Struct({ awards: Schema.Array(Award) });

const payAwards = Effect.fnUntraced(function* (awards: readonly EventAward[], now: number) {
  const ledger = yield* Ledger;
  const events = yield* Events;
  const recorded = yield* ledger.recordedKeys(awards.map((award) => award.awardId));
  const payments = eventPayments(awards, recorded);
  const players = yield* (yield* Logins).players(payments.map((payment) => payment.account));
  let leafPaid = 0;
  for (const { account, idempotencyKey, amount, xp, detail } of payments) {
    const playerId = players.get(account) ?? ownPlayer(account);
    const entry = yield* ledger.insert(
      draftEntry({ kind: "earn", playerId, amount, source: "event", xp, idempotencyKey }),
      now,
    );
    yield* events.insert(
      playerId,
      {
        type: "leaf_earned",
        data: {
          source: "event",
          leaf: entry.balanceDelta,
          xp: entry.xpDelta,
          detail,
          occurred_at: new Date(now).toISOString(),
        },
      },
      now,
    );
    leafPaid += amount;
  }
  return { recorded: payments.length, leafPaid };
});

export const runEventAwards = Effect.gen(function* () {
  const { webUrl, backendUrl, backendToken } = yield* AppConfig;
  if (webUrl === undefined || backendToken === undefined) return undefined;
  const feed = { baseUrl: webUrl, token: backendToken };
  const backend = { baseUrl: backendUrl, token: backendToken };
  const awards = yield* paidToPrimary(
    backend,
    readFeed("event_awards", feed, "/internal/v1/events/awards", AwardFeed).pipe(
      Effect.map((read) => read.awards.map(({ playerUuid, ...award }) => ({ ...award, account: playerUuid }))),
    ),
  );
  if (awards.length === 0) return { recorded: 0, leafPaid: 0 };
  const sql = yield* SqlClient.SqlClient;
  return yield* sql.withTransaction(payAwards(awards, yield* Clock.currentTimeMillis)).pipe(Effect.orDie);
});

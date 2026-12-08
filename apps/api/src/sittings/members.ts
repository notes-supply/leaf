import { Cache, Clock, Context, Data, Duration, Effect, Layer, Option, Redacted, Ref, Schema } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

import { Allowances } from "../allowance.ts";
import { askBackend, type Asked, logFailure, UnexpectedStatus } from "../backend/failure.ts";
import { AppConfig, DISCORD_API } from "../config.ts";
import type { DiscordId } from "../wire.ts";

export const KEPT_FOR = Duration.seconds(5);
const USERS_KEPT_FOR = Duration.millis(1500);
export const ASKED_AGAIN_AFTER = 1000;
export const ASKS = { rate: 6 / 60, burst: 6 } as const;
// Global allowance for `/leaf` card polling so cards never spend the bot's limits needed for raid seating.
export const CARD_ASKS = { rate: 1, burst: 10 } as const;
const QUIET_FOR_MS = 5000;
const ASK_WITHIN = Duration.seconds(3);
const USERS_WITHIN = Duration.seconds(2);
const KEPT = 500;

const Instance = Schema.Struct({ users: Schema.Array(Schema.String) });

interface Heard {
  readonly users: ReadonlySet<string>;
  readonly at: number;
}

export type InCall = "in" | "out" | "unchecked";

export interface Asker {
  readonly playerId: string;
  readonly discord: DiscordId;
}

class Unchecked extends Data.TaggedError("Unchecked") {}

const quietFor = (response: HttpClientResponse.HttpClientResponse): number => {
  const seconds = Number(response.headers["retry-after"]);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : QUIET_FOR_MS;
};

export class CallMembers extends Context.Service<
  CallMembers,
  {
    readonly check: (instance: string, asker: Asker) => Effect.Effect<InCall>;
    readonly users: (instance: string) => Effect.Effect<readonly string[] | null>;
  }
>()("leaf/CallMembers") {
  static readonly layer = Layer.effect(
    CallMembers,
    Effect.gen(function* () {
      const { activity: app } = yield* AppConfig;
      const client = yield* HttpClient.HttpClient;
      const token = app?.botToken;
      const quietUntil = yield* Ref.make(0);
      const asks = new Allowances([ASKS], KEPT);
      const cardAsks = new Allowances([CARD_ASKS], 1);

      const fetchUsers = (instance: string, within: Duration.Duration) =>
        Effect.gen(function* () {
          const startedAt = yield* Clock.currentTimeMillis;
          if (app === undefined || token === undefined || startedAt < (yield* Ref.get(quietUntil)))
            return yield* new Unchecked();
          const url = `${DISCORD_API}/applications/${app.clientId}/activity-instances/${encodeURIComponent(instance)}`;
          return yield* client
            .execute(
              HttpClientRequest.get(url).pipe(
                HttpClientRequest.setHeader("authorization", `Bot ${Redacted.value(token)}`),
                HttpClientRequest.acceptJson,
              ),
            )
            .pipe(
              Effect.flatMap((response): Effect.Effect<readonly string[], Asked> => {
                if (response.status === 404) return Effect.succeed<readonly string[]>([]);
                if (response.status === 429)
                  return Clock.currentTimeMillis.pipe(
                    // Measure `Retry-After` from when Discord returned the 429; never cut an existing wait short.
                    Effect.flatMap((receivedAt) =>
                      Ref.update(quietUntil, (until) => Math.max(until, receivedAt + quietFor(response))),
                    ),
                    Effect.andThen(Effect.fail(new UnexpectedStatus({ status: 429 }))),
                  );
                return HttpClientResponse.filterStatusOk(response).pipe(
                  Effect.flatMap(HttpClientResponse.schemaBodyJson(Instance)),
                  Effect.map((body) => body.users),
                );
              }),
              askBackend("Discord /activity-instances", within),
              // Logged with the route and why alone: never the request, which holds the token.
              Effect.tapError((failure) => logFailure("Discord could not say who is in a call", failure)),
              Effect.mapError(() => new Unchecked()),
            );
        });

      const ask = (instance: string) =>
        Effect.gen(function* () {
          const users = yield* fetchUsers(instance, ASK_WITHIN);
          const at = yield* Clock.currentTimeMillis;
          return { users: new Set(users), at } satisfies Heard;
        });

      const heard = yield* Cache.makeWith(ask, { capacity: KEPT, timeToLive: () => KEPT_FOR });
      const cardUsers = yield* Cache.makeWith(
        (instance: string) =>
          Effect.gen(function* () {
            const now = yield* Clock.currentTimeMillis;
            if (!cardAsks.take("cards", now, [1])) return yield* new Unchecked();
            return yield* fetchUsers(instance, USERS_WITHIN);
          }),
        { capacity: KEPT, timeToLive: () => USERS_KEPT_FOR },
      );

      return CallMembers.of({
        check: (instance, { playerId, discord }) =>
          Effect.gen(function* () {
            const kept = yield* Cache.getOption(heard, instance);
            const now = yield* Clock.currentTimeMillis;
            if (Option.isSome(kept)) {
              if (kept.value.users.has(discord)) return "in" as const;
              if (now - kept.value.at < ASKED_AGAIN_AFTER) return "out" as const;
            }
            if (!asks.take(playerId, now, [1])) return "unchecked" as const;
            const fresh = Option.isSome(kept)
              ? yield* Cache.refresh(heard, instance)
              : yield* Cache.get(heard, instance);
            return fresh.users.has(discord) ? ("in" as const) : ("out" as const);
          }).pipe(Effect.catchTag("Unchecked", () => Effect.succeed("unchecked" as const))),
        users: (instance) =>
          Cache.get(cardUsers, instance).pipe(Effect.catchTag("Unchecked", () => Effect.succeed(null))),
      });
    }),
  );
}

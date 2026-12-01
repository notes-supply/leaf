/**
 * Who is in a launch of the raid in a Discord call, as Discord says: a call's table seats only
 * someone Discord has in that launch, never on the page's word. Leaf asks Discord for the launch
 * (`GET /applications/{id}/activity-instances/{instance}`, with the application's bot's token) and
 * keeps whatever it heard `KEPT_FOR`: who is in it, nobody (a launch Discord does not know), or no
 * answer. So a call's arrivals mostly share one question. Someone not in a kept answer may have come
 * into the call after it: Discord is asked again, once that answer is `ASKED_AGAIN_AFTER` old.
 *
 * The bot's limits are everyone's, so one player cannot spend them: Leaf asks Discord for a player
 * only within their allowance (`ASKS`), and after a 429 asks nothing at all until Discord's
 * `Retry-After` has passed. With no bot token, no answer, or no asking left, nobody is let in: the
 * check fails closed.
 */
import { Cache, Clock, Context, Data, Duration, Effect, Layer, Option, Redacted, Ref, Schema } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

import { Allowances } from "../allowance.ts";
import { askBackend, type Asked, logFailure, UnexpectedStatus } from "../backend/failure.ts";
import { AppConfig, DISCORD_API } from "../config.ts";
import type { DiscordId } from "../wire.ts";

/** How long whatever Discord said of a launch is kept, and how long a card's participant lookup is coalesced. */
export const KEPT_FOR = Duration.seconds(5);
const USERS_KEPT_FOR = Duration.millis(1500);
/** How old a kept answer must be before someone missing from it has Discord asked again. */
export const ASKED_AGAIN_AFTER = 1000;
/** How often Leaf asks Discord for one player: six at once, then one every ten seconds. */
export const ASKS = { rate: 6 / 60, burst: 6 } as const;
/** Global allowance for `/leaf` card polling so cards never spend the bot's limits needed for raid seating. */
export const CARD_ASKS = { rate: 1, burst: 10 } as const;
/** How long Leaf asks Discord nothing after a 429 that does not say. */
const QUIET_FOR_MS = 5000;
/** How long Discord has to answer a sitting's check, and a card's participant refresh. */
const ASK_WITHIN = Duration.seconds(3);
const USERS_WITHIN = Duration.seconds(2);
/** How many launches' answers, and players' allowances, are kept at once. */
const KEPT = 500;

/** A launch as Discord answers, of what Leaf reads: the Discord ids of everyone in it. */
const Instance = Schema.Struct({ users: Schema.Array(Schema.String) });

/** Discord's word on a launch: who is in it, and when Leaf heard it. */
interface Heard {
  readonly users: ReadonlySet<string>;
  readonly at: number;
}

/** Whether someone is in a launch: in it, not in it, or Leaf cannot tell now. */
export type InCall = "in" | "out" | "unchecked";

/** Who asks: their Leaf id, whose allowance it is, and their Discord account. */
export interface Asker {
  readonly playerId: string;
  readonly discord: DiscordId;
}

/** Leaf has no way to ask Discord, may not ask it now, or Discord gave no answer it could use. */
class Unchecked extends Data.TaggedError("Unchecked") {}

/** How long a 429 asks Leaf to wait, in milliseconds, by its `Retry-After` in seconds. */
const quietFor = (response: HttpClientResponse.HttpClientResponse): number => {
  const seconds = Number(response.headers["retry-after"]);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : QUIET_FOR_MS;
};

export class CallMembers extends Context.Service<
  CallMembers,
  {
    /** Whether a Discord account is in a launch, as Discord says (or said within `KEPT_FOR`). */
    readonly check: (instance: string, asker: Asker) => Effect.Effect<InCall>;
    /** Who Discord says is currently in a launch, or `null` when Discord cannot be asked or does not answer. */
    readonly users: (instance: string) => Effect.Effect<readonly string[] | null>;
  }
>()("leaf/CallMembers") {
  static readonly layer = Layer.effect(
    CallMembers,
    Effect.gen(function* () {
      const { activity: app } = yield* AppConfig;
      const client = yield* HttpClient.HttpClient;
      const token = app?.botToken;
      /** Until when Discord asked Leaf to ask nothing (a 429), by Leaf's clock. */
      const quietUntil = yield* Ref.make(0);
      const asks = new Allowances([ASKS], KEPT);
      const cardAsks = new Allowances([CARD_ASKS], 1);

      /** Discord's word on a launch, now: nobody in one it does not know. */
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

      // Whatever was heard is kept as long: who is in a launch, nobody, or no answer.
      const heard = yield* Cache.makeWith(ask, { capacity: KEPT, timeToLive: () => KEPT_FOR });
      // Card participant lookups coalesce concurrent/nearby requests per instance and stay within their own budget.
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
              // Not in an answer from before they came into the call, maybe: asked again once it is old enough.
              if (now - kept.value.at < ASKED_AGAIN_AFTER) return "out" as const;
            }
            // Discord is to be asked: only within the player's allowance.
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

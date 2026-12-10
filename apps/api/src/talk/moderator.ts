import { type PlayerId, utcDay } from "@sequoia-leaf/core";
import { Cause, Clock, Context, Duration, Effect, Layer, Metric, Result, Schedule, Schema } from "effect";
import { HttpClient, HttpClientError, HttpClientRequest, HttpClientResponse } from "effect/http";
import { SqlClient, SqlSchema } from "effect/sql";

import { AppConfig, type ModeratorAt } from "../config.ts";
import { seriesOf } from "../metrics.ts";
import { Tuning } from "../tuning/tuning.ts";

/** What the moderator said of a line, and how Leaf knew: or `resting`, when it could not be asked. */
export type Verdict =
  { readonly how: "cache" | "model"; readonly unsafe: number; readonly label: string } | { readonly how: "resting" };

const RESTING: Verdict = { how: "resting" };

/** The Worker's answer (`infra/moderator/`): how likely a moderator would remove the line, and what it cost. */
const Answer = Schema.Struct({
  unsafe: Schema.Finite,
  label: Schema.String,
  confidence: Schema.Finite,
  tokens: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  policy: Schema.String,
});

/** As long as Leaf waits for the Worker: a line is `resting` after it. There is no second try. */
export const ASK_FOR = Duration.seconds(2);
const FLUSH_EVERY = Duration.seconds(10);
const HOUR = 60 * 60_000;

const judged = seriesOf(
  Metric.counter("leaf_talk_judged_total", {
    description: "Lines judged, by how: a verdict remembered, a call to the moderator, or none to be had",
    incremental: true,
  }),
);
const tokensSpent = Metric.counter("leaf_talk_tokens_total", {
  description: "Tokens the moderator says it spent",
  incremental: true,
});

/** No verdict to be had, and why, which is logged without the line or who said it. */
const resting = (why: string) =>
  Effect.as(
    Effect.andThen(
      Metric.update(judged({ how: "resting" }), 1),
      Effect.logWarning("talk_resting").pipe(Effect.annotateLogs({ why })),
    ),
    RESTING,
  );

const whyNot = (error: unknown): string =>
  Cause.isTimeoutError(error) ? "timeout" : HttpClientError.isHttpClientError(error) ? "http" : "answer";

interface Remembered {
  readonly unsafe: number;
  readonly label: string;
  readonly at: number;
}

const Spent = Schema.Struct({ calls: Schema.Int, tokens: Schema.Int });

/**
 * Judges a line, cheapest first: a verdict remembered for the line itself, whatever its case
 * (`talk.cache`; not its skeleton, which "therapist" and "the rapist" share), then the
 * day's budget (`talk.day`: calls for everyone, and for one player), then one call to the moderator
 * Worker. Anything else is `resting`: no Worker set, the budget spent, a timeout, an answer that is
 * not 200 or not the Worker's shape. The day's calls are written to `talk_days` every 10 s and as
 * Leaf stops, so a restart does not forget them.
 */
export class Moderator extends Context.Service<
  Moderator,
  { readonly judge: (player: PlayerId, text: string) => Effect.Effect<Verdict> }
>()("leaf/Moderator") {
  static readonly layer = Layer.effect(
    Moderator,
    Effect.gen(function* () {
      const { moderator } = yield* AppConfig;
      const tuning = yield* Tuning;
      const sql = yield* SqlClient.SqlClient;
      const client = yield* HttpClient.HttpClient;
      const remembered = new Map<string, Remembered>();
      const today = SqlSchema.findAll({
        Request: Schema.Int,
        Result: Spent,
        execute: (day) => sql`SELECT calls, tokens FROM talk_days WHERE day = ${day}`,
      });
      const day = utcDay(yield* Clock.currentTimeMillis);
      const [had] = yield* Effect.orDie(today(day));
      const spent = { day, calls: had?.calls ?? 0, each: new Map<PlayerId, number>() };
      const unwritten = { day, calls: 0, tokens: 0 };

      const flush = Effect.suspend(() => {
        const { day: on, calls, tokens } = unwritten;
        if (calls === 0 && tokens === 0) return Effect.void;
        unwritten.calls = 0;
        unwritten.tokens = 0;
        return Effect.orDie(sql`
          INSERT INTO talk_days (day, calls, tokens) VALUES (${on}, ${calls}, ${tokens})
          ON CONFLICT (day) DO UPDATE SET calls = calls + excluded.calls, tokens = tokens + excluded.tokens
        `);
      });
      yield* Effect.forkScoped(Effect.repeat(flush, Schedule.spaced(FLUSH_EVERY)));
      yield* Effect.addFinalizer(() => flush);

      const ask = (worker: ModeratorAt, text: string) =>
        client
          .execute(
            HttpClientRequest.post(worker.url).pipe(
              HttpClientRequest.bearerToken(worker.token),
              HttpClientRequest.acceptJson,
              HttpClientRequest.bodyJsonUnsafe({ text }),
            ),
          )
          .pipe(
            Effect.flatMap(HttpClientResponse.filterStatusOk),
            Effect.flatMap(HttpClientResponse.schemaBodyJson(Answer)),
            Effect.timeout(ASK_FOR),
          );

      const judge = (player: PlayerId, text: string) =>
        Effect.gen(function* () {
          const key = text.toLowerCase();
          const data = tuning.talk();
          const now = yield* Clock.currentTimeMillis;
          const hit = remembered.get(key);
          remembered.delete(key);
          if (hit !== undefined && now - hit.at < data.cache.hours * HOUR) {
            remembered.set(key, hit);
            yield* Metric.update(judged({ how: "cache" }), 1);
            return { how: "cache", unsafe: hit.unsafe, label: hit.label } satisfies Verdict;
          }
          if (utcDay(now) !== spent.day) {
            yield* flush;
            spent.day = unwritten.day = utcDay(now);
            spent.calls = 0;
            spent.each.clear();
          }
          if (moderator === undefined) return yield* resting("no_worker");
          const mine = spent.each.get(player) ?? 0;
          if (spent.calls >= data.day.calls) return yield* resting("day_spent");
          if (mine >= data.day.each) return yield* resting("player_day_spent");
          spent.calls++;
          unwritten.calls++;
          spent.each.set(player, mine + 1);
          const answer = yield* Effect.result(ask(moderator, text));
          if (Result.isFailure(answer)) return yield* resting(whyNot(answer.failure));
          const { unsafe, label, tokens } = answer.success;
          unwritten.tokens += tokens;
          yield* Metric.update(tokensSpent, tokens);
          yield* Metric.update(judged({ how: "model" }), 1);
          remembered.set(key, { unsafe, label, at: now });
          for (const old of remembered.keys()) {
            if (remembered.size <= data.cache.size) break;
            remembered.delete(old);
          }
          return { how: "model", unsafe, label } satisfies Verdict;
        });

      return Moderator.of({ judge });
    }),
  );
}

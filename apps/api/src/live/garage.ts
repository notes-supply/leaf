import type { PlayerId } from "@sequoia-leaf/core";
import { finish } from "@sequoia-leaf/country/city/buggy.ts";
import type { Answer, Job, Workshop } from "@sequoia-leaf/country/city/garage.ts";
import { Cause, Clock, Effect, Queue } from "effect";
import { SqlClient } from "effect/sql";

interface Request {
  player: PlayerId;
  job: Job;
  reply: (answer: Answer) => void;
}

/** Existing keys stay valid. Making a new one requires the delivered chassis.
 * Only a conversation at the garage reads the completed projects. No query runs on a driving tick. */
export const garageBook = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const queue = yield* Queue.unbounded<Request>();
  const check = ({ player, job }: Request) =>
    Effect.gen(function* () {
      const earned = sql`SELECT 1 FROM play_state WHERE game='works' AND player_id=${player} AND json_valid(state)
      AND json_extract(state,'$.depot.fieldbuggy')>0
      AND EXISTS (SELECT 1 FROM json_each(state,'$.done') WHERE value='fieldbuggy')`;
      if (finish(job)) {
        const now = yield* Clock.currentTimeMillis;
        yield* sql`INSERT INTO works_buggies (player_id,paint,built_at)
        SELECT ${player},${job},${now} WHERE EXISTS (${earned})
        ON CONFLICT(player_id) DO NOTHING`;
      }
      const [row] = yield* sql<{ paint: string }>`SELECT paint FROM works_buggies WHERE player_id=${player}`;
      if (row && finish(row.paint)) return row.paint;
      if (job === "plans" && (yield* earned).length) return "plans" as const;
      return "locked" as const;
    });
  const settle = (request: Request) =>
    check(request).pipe(
      Effect.catchCause((cause) =>
        Cause.hasInterruptsOnly(cause)
          ? Effect.interrupt
          : Effect.as(Effect.logWarning("West Gate Garage", cause), "retry" as const),
      ),
      Effect.map(request.reply),
    );
  yield* Effect.forkScoped(Effect.forever(Effect.flatMap(Queue.take(queue), settle)));
  return (player: PlayerId): Workshop =>
    (job, reply) => {
      Queue.offerUnsafe(queue, { player, job, reply });
    };
});

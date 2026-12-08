// Commits are written to SQLite's write-ahead log but not synced (`synchronous = NORMAL`, `db.ts`), so the thread that serves never waits on the disk.
import { Duration, Effect, Layer, Metric, Schedule, Schema } from "effect";
import { Rpc, RpcClient, RpcGroup, RpcWorker } from "effect/rpc";

import { pool } from "./platform.ts";

const EVERY = Duration.seconds(1);
const ANSWERS_IN = Duration.seconds(30);
const AFTER_FAILING = Duration.minutes(1);
export const BACKSTOP_PAGES = 4000;

export const Checkpointed = Schema.Struct({ busy: Schema.Boolean, log: Schema.Int, copied: Schema.Int });

export class Checkpointing extends RpcGroup.make(Rpc.make("Checkpoint", { success: Checkpointed })) {}

const checkpointSeconds = Metric.histogram("leaf_database_checkpoint_seconds", {
  description: "How long each checkpoint of the database's log took, on the checkpoint worker",
  boundaries: Metric.exponentialBoundaries({ start: 0.0005, factor: 2, count: 14 }),
});
const logPages = Metric.gauge("leaf_database_log_pages", {
  description: "The database's write-ahead log, in pages, as the last checkpoint found it",
});
const notCopied = Metric.gauge("leaf_database_log_pages_not_copied", {
  description: "The pages of the log the last checkpoint could not copy into the database (a reader was on them)",
});

export const checkpointsOf = (database: string) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const client = yield* RpcClient.make(Checkpointing);
      const once = client.Checkpoint().pipe(
        Effect.timeout(ANSWERS_IN),
        Effect.timed,
        Effect.flatMap(([took, { log, copied }]) =>
          Effect.all([
            Metric.update(checkpointSeconds, Duration.toSeconds(took)),
            Metric.update(logPages, log),
            Metric.update(notCopied, Math.max(0, log - copied)),
          ]),
        ),
        Effect.catchCause((cause) =>
          Effect.logError("A checkpoint of the database failed (Leaf asks again in a minute)", cause).pipe(
            Effect.andThen(Effect.sleep(AFTER_FAILING)),
          ),
        ),
      );
      yield* Effect.forkScoped(Effect.repeat(once, Schedule.spaced(EVERY)));
    }),
  ).pipe(
    Layer.provide(pool(new URL("./checkpointer.ts", import.meta.url), 1)),
    Layer.provide(RpcWorker.layerInitialMessage(Schema.String, Effect.succeed(database))),
  );

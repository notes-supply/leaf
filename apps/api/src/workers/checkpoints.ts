/**
 * The database's checkpoints, done on a thread of their own. Leaf writes to SQLite's write-ahead log
 * without waiting for the disk (`synchronous = NORMAL`, `db.ts`): a commit is written but not
 * synced, so the thread that serves never waits on the disk to say it is done. A checkpoint (copying
 * the log into the database) syncs the log first and the database after, and so makes everything
 * committed before it safe from the machine stopping. Leaf asks a worker for one every second, on a
 * connection of its own (`checkpointer.ts`): a commit is safe within about a second, and none of
 * the waiting happens where requests are answered. A checkpoint that cannot copy everything (a
 * reader is on an older part of the log) copies what it can and leaves the rest to the next.
 *
 * Should the worker fail, Leaf's own connection checkpoints as the log passes `BACKSTOP_PAGES`,
 * which holds the thread that serves while it does, as every commit did before.
 */
import { Duration, Effect, Layer, Metric, Schedule, Schema } from "effect";
import { Rpc, RpcClient, RpcGroup, RpcWorker } from "effect/rpc";

import { pool } from "./platform.ts";

/** How often a checkpoint is asked for: how long a commit may wait to be safe from the machine stopping. */
const EVERY = Duration.seconds(1);
/** How long a checkpoint has to answer: far longer than any takes, so only a worker that hangs is cut off. */
const ANSWERS_IN = Duration.seconds(30);
/** How long Leaf waits after a checkpoint that failed before it asks for another: its log line says so. */
const AFTER_FAILING = Duration.minutes(1);
/** How long the log may grow, in pages of 4 KiB, before Leaf's own connection checkpoints it: 16 MiB, four times SQLite's own. */
export const BACKSTOP_PAGES = 4000;

/** What a checkpoint did: whether it was kept from starting, how long the log is and how much of it is now in the database, in pages. */
export const Checkpointed = Schema.Struct({ busy: Schema.Boolean, log: Schema.Int, copied: Schema.Int });

/** The checkpoint worker's one question. */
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

/** A checkpoint every second, by a worker on the database at `database`, for as long as the layer lasts. */
export const checkpointsOf = (database: string) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const client = yield* RpcClient.make(Checkpointing);
      const once = client.Checkpoint().pipe(
        // A worker that does not answer is a checkpoint that failed: said, and asked again.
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

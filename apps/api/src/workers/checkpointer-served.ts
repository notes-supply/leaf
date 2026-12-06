/**
 * The checkpoint worker (`checkpoints.ts`): a connection of its own to the database it is told of as
 * it starts, and a passive checkpoint each time it is asked, which waits for no reader and no writer
 * and copies what it can. It syncs the log before it copies and the database after.
 */
import { BunRuntime } from "@effect/platform-bun";
import { SqliteClient } from "@effect/sql-sqlite-bun";
import { Effect, Layer, Schema } from "effect";
import { RpcServer, RpcWorker } from "effect/rpc";
import { SqlClient } from "effect/sql";

import { Checkpointed, Checkpointing } from "./checkpoints.ts";
import { overWorker } from "./platform.ts";

/** What `PRAGMA wal_checkpoint` answers: whether it was kept from starting, the log's pages, and how many are copied. */
const Answer = Schema.Struct({ busy: Schema.Int, log: Schema.Int, checkpointed: Schema.Int });

const handlers = Checkpointing.toLayer(
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const read = Schema.decodeUnknownEffect(Answer);
    return Checkpointing.of({
      Checkpoint: () =>
        sql`PRAGMA wal_checkpoint(PASSIVE)`.pipe(
          Effect.flatMap(([row]) => read(row)),
          Effect.map(({ busy, log, checkpointed }) =>
            Checkpointed.make({ busy: busy !== 0, log, copied: checkpointed }),
          ),
          Effect.orDie,
        ),
    });
  }),
);

/** The database's connection, at the file the serving thread names as it starts this worker. */
const database = Layer.unwrap(
  Effect.map(RpcWorker.initialMessage(Schema.String), (filename) => SqliteClient.layer({ filename })),
).pipe(Layer.orDie);

BunRuntime.runMain(
  Layer.launch(
    RpcServer.layer(Checkpointing).pipe(Layer.provide(handlers), Layer.provide(database), Layer.provide(overWorker)),
  ),
);

import { BunRuntime } from "@effect/platform-bun";
import { SqliteClient } from "@effect/sql-sqlite-bun";
import { Effect, Layer, Schema } from "effect";
import { RpcServer, RpcWorker } from "effect/rpc";
import { SqlClient } from "effect/sql";

import { Checkpointed, Checkpointing } from "./checkpoints.ts";
import { overWorker } from "./platform.ts";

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

const database = Layer.unwrap(
  Effect.map(RpcWorker.initialMessage(Schema.String), (filename) => SqliteClient.layer({ filename })),
).pipe(Layer.orDie);

BunRuntime.runMain(
  Layer.launch(
    RpcServer.layer(Checkpointing).pipe(Layer.provide(handlers), Layer.provide(database), Layer.provide(overWorker)),
  ),
);

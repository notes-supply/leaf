import { dirname, join } from "node:path";

import { BunServices } from "@effect/platform-bun";
import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-bun";
import { Effect, FileSystem, Layer, String as Str } from "effect";
import { SqlClient } from "effect/sql";

import { AppConfig } from "./config.ts";
import { BACKSTOP_PAGES, checkpointsOf } from "./workers/checkpoints.ts";

const MIGRATIONS = join(import.meta.dir, "..", "migrations");

// The old table stays, so an older version can still start on it.
// The applied migrations' old record is copied into the migrator's table, so the migrator does not apply them again.
const adoptOldRecord = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const old = yield* sql`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'`;
  if (old.length === 0) {
    return;
  }
  yield* sql.withTransaction(
    Effect.gen(function* () {
      yield* sql`
        CREATE TABLE IF NOT EXISTS effect_sql_migrations (
          migration_id integer PRIMARY KEY NOT NULL,
          created_at datetime NOT NULL DEFAULT current_timestamp,
          name VARCHAR(255) NOT NULL
        )
      `;
      yield* sql`
        INSERT OR IGNORE INTO effect_sql_migrations (migration_id, name, created_at)
        SELECT CAST(substr(name, 1, 4) AS INTEGER), substr(name, 6, length(name) - 9),
               datetime(applied_at / 1000, 'unixepoch')
        FROM schema_migrations
      `;
    }),
  );
});

export const databaseAt = (filename: string) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`PRAGMA foreign_keys = ON`;
      yield* sql`PRAGMA synchronous = NORMAL`;
      yield* sql`PRAGMA wal_autocheckpoint = ${sql.literal(String(BACKSTOP_PAGES))}`;
      yield* adoptOldRecord;
      yield* SqliteMigrator.run({ loader: SqliteMigrator.fromFileSystem(MIGRATIONS) });
    }),
  ).pipe(
    Layer.provide(BunServices.layer),
    Layer.provideMerge(SqliteClient.layer({ filename, transformQueryNames: Str.camelToSnake })),
    (database) => (filename === ":memory:" ? database : checkpointsOf(filename).pipe(Layer.provideMerge(database))),
  );

export const Database = Layer.unwrap(
  Effect.gen(function* () {
    const { databasePath } = yield* AppConfig;
    const fs = yield* FileSystem.FileSystem;
    yield* fs.makeDirectory(dirname(databasePath), { recursive: true });
    return databaseAt(databasePath);
  }),
).pipe(Layer.provide(BunServices.layer));

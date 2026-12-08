import { Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

export type SyncMode = "recent" | "deep";

export type SyncResult =
  | { readonly status: "busy" }
  | { readonly status: "started" }
  | {
      readonly status: "synced";
      readonly recorded: number;
      readonly leafPaid: number;
    };

export const SETTLE_MS = 30_000;
export const RECENT_OVERLAP_MS = 20 * 60_000;
export const DEEP_LOOKBACK_MS = 7 * 24 * 60 * 60_000;
export const MAX_WINDOW_MS = 30 * 24 * 60 * 60_000;
const LEASE_MS = 60_000;

const SyncState = Schema.Struct({ startedAt: Schema.NullOr(Schema.Int), cursor: Schema.NullOr(Schema.Int) });

// `write` must record each thing once however often a window is read again: windows overlap on purpose.
export const windowedSync = <T, E, R, RW>(
  name: string,
  now: number,
  mode: SyncMode,
  read: (from: number, to: number) => Effect.Effect<readonly T[], E, R>,
  write: (
    items: readonly T[],
    from: number,
    to: number,
  ) => Effect.Effect<{ readonly recorded: number; readonly leafPaid: number }, never, RW>,
): Effect.Effect<SyncResult, E, R | RW | SqlClient.SqlClient> =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const state = SqlSchema.findOneOption({
      Request: Schema.String,
      Result: SyncState,
      execute: (feed) => sql`SELECT started_at AS startedAt, cursor FROM sync_state WHERE name = ${feed}`,
    });
    const lease = yield* sql`
      UPDATE sync_state SET locked_until = ${now + LEASE_MS}
      WHERE name = ${name} AND locked_until <= ${now}
      RETURNING name
    `.pipe(Effect.orDie);
    if (lease.length === 0) {
      return { status: "busy" } satisfies SyncResult;
    }
    const release = sql`UPDATE sync_state SET locked_until = 0 WHERE name = ${name}`.pipe(Effect.orDie);
    return yield* Effect.gen(function* () {
      const { startedAt, cursor } = Option.getOrElse(yield* state(name).pipe(Effect.orDie), () => ({
        startedAt: null,
        cursor: null,
      }));
      if (startedAt === null || cursor === null) {
        yield* sql`UPDATE sync_state SET started_at = ${now}, cursor = ${now} WHERE name = ${name}`.pipe(Effect.orDie);
        return { status: "started" } satisfies SyncResult;
      }
      const settled = now - SETTLE_MS;
      const reach = mode === "recent" ? cursor - RECENT_OVERLAP_MS : settled - DEEP_LOOKBACK_MS;
      const from = Math.max(startedAt, reach);
      const to = Math.min(settled, from + MAX_WINDOW_MS);
      const items = from < to ? yield* read(from, to) : [];
      return yield* sql
        .withTransaction(
          Effect.gen(function* () {
            const { recorded, leafPaid } = yield* write(items, from, to);
            if (mode === "recent") {
              yield* sql`UPDATE sync_state SET cursor = MAX(cursor, ${to}) WHERE name = ${name}`;
            }
            return { status: "synced", recorded, leafPaid } satisfies SyncResult;
          }),
        )
        .pipe(Effect.orDie);
    }).pipe(Effect.ensuring(release));
  });

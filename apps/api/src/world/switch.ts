import { Effect } from "effect";
import type { SqlClient } from "effect/sql";

// Read once at the start of a take or growth sweep. A flip never interrupts a write in progress.
export const worldSwitch = (sql: SqlClient.SqlClient, name: "WORLD_OUTPOSTS" | "WORLD_GROW", fallback: boolean) =>
  sql<{ value: number | null }>`SELECT value FROM world_switches WHERE name = ${name} ORDER BY id DESC LIMIT 1`.pipe(
    Effect.map(([row]) => (row?.value == null ? fallback : row.value === 1)),
    Effect.orDie,
  );

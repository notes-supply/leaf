// Leaf's raid fights as JSON lines, one a fight, as `raid-stats.ts` exports them from a copy of the database and reads them back.
import { type FightRecord, readFight } from "@sequoia-leaf/raid/fought.ts";
import { Effect, Option, Schema } from "effect";
import type { SqlClient } from "effect/sql";

export interface Row {
  readonly at: number;
  readonly player: string;
  readonly rules: string;
  readonly fight: FightRecord;
}

const LATER = ["course", "pool", "era", "setup"] as const;
type Later = (typeof LATER)[number];

export const fightColumns = (sql: SqlClient.SqlClient) =>
  sql<{ readonly name: string }>`SELECT name FROM pragma_table_info('raid_fights')`.pipe(
    Effect.map((rows) => new Set(rows.map((row) => row.name))),
  );

export const fightLines = (sql: SqlClient.SqlClient, has: ReadonlySet<string> = new Set(LATER)) => {
  const later = (name: Later) => sql.literal(has.has(name) ? (name === "setup" ? "json(setup)" : name) : "NULL");
  return sql`
  SELECT json_object('at', at, 'player', player_id, 'rules', rules, 'run', run, 'way', way, 'course', ${later("course")},
    'trail', trail, 'pool', ${later("pool")}, 'era', ${later("era")}, 'room', room, 'kind', kind, 'across', across, 'result', result,
    'margin', margin, 'seconds', seconds, 'resolve', resolve, 'level', level, 'acorns', acorns,
    'party', json(party), 'against', json(against), 'setup', ${later("setup")}) AS line
  FROM raid_fights ORDER BY id
`;
};

const Who = Schema.Struct({ at: Schema.Int, player: Schema.String, rules: Schema.String });
const json = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown));
export function rowOf(line: string): Row | null {
  const raw = json(line);
  const who = Option.flatMap(raw, Schema.decodeUnknownOption(Who));
  if (Option.isNone(raw) || Option.isNone(who)) return null;
  const fight = readFight(raw.value, who.value.at);
  return fight === null ? null : { ...who.value, fight };
}

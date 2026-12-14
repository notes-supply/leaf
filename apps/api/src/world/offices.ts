/** The office on a player's plot is private. A company key never grants
 * access, and an order cannot supply a player or a tier. */
import type { PlayerId } from "@sequoia-leaf/core";
import { arrange, headquarters } from "@sequoia-leaf/core/interiors.ts";
import { Effect, Option, Schema } from "effect";
import { type SqlClient, SqlSchema } from "effect/sql";

import { Building, type OfficeBody } from "../api/companies.ts";
import { PlayerUuid } from "../wire.ts";

export function offices(sql: SqlClient.SqlClient) {
  // Works publishes Open.tier to its standing after each batch. Moving the
  // yard neither changes the key nor asks the simulator to load a save.
  const home = SqlSchema.findOneOption({
    Request: PlayerUuid,
    Result: Schema.Struct({ tier: Schema.Int }),
    execute: (player) => sql`
      SELECT coalesce(json_extract(s.also, '$.tier'), 0) AS tier
      FROM world_homes h LEFT JOIN standings s ON s.player_id = h.player_id AND s.game = 'works'
      WHERE h.player_id = ${player}
    `,
  });
  const keys = SqlSchema.findAll({
    Request: PlayerUuid,
    Result: Schema.Struct({ id: Schema.Int }),
    execute: (player) => sql`SELECT id FROM works_offices WHERE player_id = ${player} ORDER BY id`,
  });
  const first = SqlSchema.findOne({
    Request: PlayerUuid,
    Result: Schema.Struct({ id: Schema.Int }),
    execute: (player) => sql`
      INSERT INTO works_offices (player_id,building)
      VALUES (${player},${JSON.stringify(headquarters())}) RETURNING id
    `,
  });
  const read = SqlSchema.findOne({
    Request: Schema.Struct({ id: Schema.Int, player: PlayerUuid }),
    Result: Schema.Struct({ rev: Schema.Int, building: Schema.fromJsonString(Building) }),
    execute: ({ id, player }) =>
      sql`SELECT rev, building FROM works_offices WHERE id = ${id} AND player_id = ${player}`,
  });
  const enter = Effect.fnUntraced(function* (player: PlayerId, order: OfficeBody) {
    const plot = yield* home(player);
    if (Option.isNone(plot)) return { refused: "no_home" } as const;
    const { tier } = plot.value;
    const ids = (yield* keys(player)).map((k) => k.id);
    if (!ids.length && order.action === "enter" && order.id === undefined) ids.push((yield* first(player)).id);
    const id = order.id ?? ids[0];
    if (id === undefined || !ids.includes(id)) return { refused: "no_access" } as const;
    const { rev, building } = yield* read({ id, player });
    const hq = { id, founder: player, roster: [], rev, building, personal: { tier, offices: ids } };
    if (order.action === "enter") return { hq };
    if (order.rev !== rev) return { refused: "stale" } as const;
    const next = arrange(building, order.change, tier);
    if (typeof next === "string") return { refused: next };
    yield* sql`UPDATE works_offices SET rev=rev+1, building=${JSON.stringify(next)} WHERE id=${id} AND player_id=${player}`;
    return { hq: { ...hq, building: next, rev: rev + 1 } };
  });
  return (player: PlayerId, order: OfficeBody) => enter(player, order).pipe(sql.withTransaction, Effect.orDie);
}

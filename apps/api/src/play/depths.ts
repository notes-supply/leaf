import { type PlayerId, utcWeekStart } from "@sequoia-leaf/core";
import { lanes, type Span, type Way } from "@sequoia-leaf/raid/way.ts";
import { Context, Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { PlayerUuid } from "../wire.ts";
import { BOARD_MOST } from "./store.ts";

const Deepest = Schema.Struct({ place: Schema.Int, room: Schema.Int, at: Schema.Int });
const OnBoard = Schema.Struct({ ...Deepest.fields, playerId: PlayerUuid });
export interface DepthBoard {
  readonly top: readonly (typeof OnBoard.Type)[];
  readonly you: Option.Option<typeof Deepest.Type>;
}

export class RaidDepths extends Context.Service<
  RaidDepths,
  {
    readonly board: (way: Way, span: Span, playerId: PlayerId, now: number) => Effect.Effect<DepthBoard>;
    readonly held: (way: Way, playerId: PlayerId, now: number) => Effect.Effect<readonly number[]>;
  }
>()("leaf/RaidDepths") {
  static readonly layer = Layer.effect(
    RaidDepths,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const Where = Schema.Struct({ slot: Schema.String, since: Schema.Int });
      const placed = ({ slot, since }: typeof Where.Type) => sql`
        WITH b AS (
          SELECT player_id, json_extract(data, '$.room') AS room, updated_at AS at FROM play_kept
          WHERE game = 'raid' AND slot = ${slot} AND updated_at >= ${since}
        )
        SELECT player_id AS playerId, room, at, 1 + (
          SELECT count(*) FROM b AS o
          WHERE o.room > b.room OR (o.room = b.room AND (o.at < b.at OR (o.at = b.at AND o.player_id < b.player_id)))
        ) AS place FROM b
      `;
      const top = SqlSchema.findAll({
        Request: Where,
        Result: OnBoard,
        execute: (where) => sql`SELECT * FROM (${placed(where)}) ORDER BY place LIMIT ${BOARD_MOST}`,
      });
      const own = SqlSchema.findOneOption({
        Request: Schema.Struct({ ...Where.fields, playerId: Schema.String }),
        Result: Deepest,
        execute: ({ playerId, ...where }) => sql`SELECT * FROM (${placed(where)}) WHERE playerId = ${playerId}`,
      });
      const held = SqlSchema.findAll({
        Request: Schema.Struct({ playerId: Schema.String, since: Schema.Int }),
        Result: Schema.Struct({ slot: Schema.String }),
        execute: ({ playerId, since }) => sql`
          SELECT slot FROM play_kept WHERE player_id = ${playerId} AND game = 'raid' AND updated_at >= ${since}
        `,
      });
      return RaidDepths.of({
        board: (way, span, playerId, now) => {
          const slot = lanes(way).depth(span);
          if (slot === null) return Effect.succeed({ top: [], you: Option.none() });
          const where = { slot, since: span === "week" ? utcWeekStart(now) : 0 };
          return Effect.all({ top: top(where), you: own({ ...where, playerId }) }).pipe(Effect.orDie);
        },
        held: (way, playerId, now) =>
          held({ playerId, since: utcWeekStart(now) }).pipe(
            Effect.map((rows) =>
              rows.flatMap(({ slot }) =>
                [lanes(way).heldRoom(slot)].flatMap((room) => (room === null ? [] : [room + 1])),
              ),
            ),
            Effect.map((rooms) => rooms.toSorted((a, b) => a - b)),
            Effect.orDie,
          ),
      });
    }),
  );
}

import type { AccoladeId, PlayerId } from "@sequoia-leaf/core";
import { Context, Effect, Layer, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import type { questJson } from "../quests/json.ts";
import { PlayerUuid } from "../wire.ts";

export type PlayerEvent =
  | {
      readonly type: "leaf_earned";
      readonly data: {
        source: "raid" | "war" | "event";
        leaf: number;
        xp: number;
        detail: string;
        occurred_at: string;
        in_claim?: boolean;
      };
    }
  | { readonly type: "quest_completed"; readonly data: { quest: ReturnType<typeof questJson> } }
  | {
      readonly type: "quest_rerolled";
      readonly data: { replaced: ReturnType<typeof questJson>; quest: ReturnType<typeof questJson>; leaf: number };
    }
  | { readonly type: "level_up"; readonly data: { level: number; leaf: number } }
  | {
      readonly type: "achievement_paid";
      readonly data: {
        award_id: string;
        ladder: string;
        milestone: string;
        tier: string | null;
        threshold: number | null;
        label: string | null;
        leaf: number;
        xp: number;
        earned_at: string;
      };
    }
  | { readonly type: "accolade_earned"; readonly data: { id: AccoladeId } }
  | { readonly type: "company_invited"; readonly data: { company: number; founder: PlayerId } }
  | { readonly type: "company_joined"; readonly data: { company: number; player: PlayerId } }
  | { readonly type: "camp_liked"; readonly data: { by: { id: string; username: string } } }
  | {
      readonly type: "held_taken";
      readonly data: { game: string; slot: string; by: { id: string; username: string } };
    };

const StoredEvent = Schema.Struct({ id: Schema.Int, type: Schema.String, data: Schema.String, createdAt: Schema.Int });
export type StoredEvent = typeof StoredEvent.Type;

const PlayersEvent = Schema.Struct({ ...StoredEvent.fields, playerId: PlayerUuid });
export type PlayersEvent = typeof PlayersEvent.Type;

export class Events extends Context.Service<
  Events,
  {
    readonly insert: (playerId: PlayerId, event: PlayerEvent, now: number) => Effect.Effect<void>;
    readonly after: (playerId: PlayerId, afterId: number, limit: number) => Effect.Effect<readonly StoredEvent[]>;
    readonly latest: (playerId: PlayerId, limit: number) => Effect.Effect<readonly StoredEvent[]>;
    readonly latestId: Effect.Effect<number>;
    readonly latestIdOf: (playerId: PlayerId) => Effect.Effect<number>;
    readonly allAfter: (afterId: number, limit: number) => Effect.Effect<readonly PlayersEvent[]>;
    readonly everyoneAfter: (
      types: readonly string[],
      afterId: number,
      limit: number,
    ) => Effect.Effect<readonly PlayersEvent[]>;
    readonly everyoneLatest: (types: readonly string[], limit: number) => Effect.Effect<readonly PlayersEvent[]>;
  }
>()("leaf/Events") {
  static readonly layer = Layer.effect(
    Events,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const after = SqlSchema.findAll({
        Request: Schema.Struct({ playerId: Schema.String, afterId: Schema.Int, limit: Schema.Int }),
        Result: StoredEvent,
        execute: ({ playerId, afterId, limit }) => sql`
          SELECT id, type, data, created_at AS createdAt FROM events
          WHERE player_id = ${playerId} AND id > ${afterId}
          ORDER BY id LIMIT ${limit}
        `,
      });
      const latest = SqlSchema.findAll({
        Request: Schema.Struct({ playerId: Schema.String, limit: Schema.Int }),
        Result: StoredEvent,
        execute: ({ playerId, limit }) => sql`
          SELECT id, type, data, created_at AS createdAt FROM events
          WHERE player_id = ${playerId}
          ORDER BY id DESC LIMIT ${limit}
        `,
      });
      const latestId = SqlSchema.findOne({
        Request: Schema.Void,
        Result: Schema.Struct({ id: Schema.Int }),
        execute: () => sql`SELECT COALESCE(MAX(id), 0) AS id FROM events`,
      });
      const latestIdOf = SqlSchema.findOne({
        Request: Schema.String,
        Result: Schema.Struct({ id: Schema.Int }),
        execute: (playerId) => sql`SELECT COALESCE(MAX(id), 0) AS id FROM events WHERE player_id = ${playerId}`,
      });
      const allAfter = SqlSchema.findAll({
        Request: Schema.Struct({ afterId: Schema.Int, limit: Schema.Int }),
        Result: PlayersEvent,
        execute: ({ afterId, limit }) => sql`
          SELECT id, player_id AS playerId, type, data, created_at AS createdAt FROM events
          WHERE id > ${afterId} ORDER BY id LIMIT ${limit}
        `,
      });
      const everyoneAfter = SqlSchema.findAll({
        Request: Schema.Struct({ types: Schema.Array(Schema.String), afterId: Schema.Int, limit: Schema.Int }),
        Result: PlayersEvent,
        execute: ({ types, afterId, limit }) => sql`
          SELECT id, player_id AS playerId, type, data, created_at AS createdAt FROM events
          WHERE id > ${afterId} AND ${sql.in("type", types)}
          ORDER BY id LIMIT ${limit}
        `,
      });
      const everyoneLatest = SqlSchema.findAll({
        Request: Schema.Struct({ types: Schema.Array(Schema.String), limit: Schema.Int }),
        Result: PlayersEvent,
        execute: ({ types, limit }) => sql`
          SELECT id, player_id AS playerId, type, data, created_at AS createdAt FROM events
          WHERE ${sql.in("type", types)}
          ORDER BY id DESC LIMIT ${limit}
        `,
      });
      return Events.of({
        insert: (playerId, event, now) =>
          sql`INSERT INTO events ${sql.insert({ playerId, type: event.type, data: JSON.stringify(event.data), createdAt: now })}`.pipe(
            Effect.asVoid,
            Effect.orDie,
          ),
        after: (playerId, afterId, limit) => after({ playerId, afterId, limit }).pipe(Effect.orDie),
        latest: (playerId, limit) =>
          latest({ playerId, limit }).pipe(
            Effect.map((events) => events.toReversed()),
            Effect.orDie,
          ),
        latestId: latestId(undefined).pipe(
          Effect.map(({ id }) => id),
          Effect.orDie,
        ),
        latestIdOf: (playerId) =>
          latestIdOf(playerId).pipe(
            Effect.map(({ id }) => id),
            Effect.orDie,
          ),
        allAfter: (afterId, limit) => allAfter({ afterId, limit }).pipe(Effect.orDie),
        everyoneAfter: (types, afterId, limit) => everyoneAfter({ types, afterId, limit }).pipe(Effect.orDie),
        everyoneLatest: (types, limit) =>
          everyoneLatest({ types, limit }).pipe(
            Effect.map((events) => events.toReversed()),
            Effect.orDie,
          ),
      });
    }),
  );
}

export function eventJsonText(event: StoredEvent): string {
  const head = JSON.stringify({ id: event.id, type: event.type, created_at: new Date(event.createdAt).toISOString() });
  return `${head.slice(0, -1)},"data":${event.data}}`;
}

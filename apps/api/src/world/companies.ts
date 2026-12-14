/** A key opens the building for reading and writing. An invitation can only
 * be accepted or declined. No request names the player making the change. */
import type { PlayerId } from "@sequoia-leaf/core";
import {
  arrange,
  canStand,
  type COMPANY_ERRORS,
  type CONFLICTS,
  headquarters,
  mayChange,
  survey,
  type Visit,
} from "@sequoia-leaf/core/interiors.ts";
import { Context, Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import {
  Building,
  type CompanyBody,
  type CompanyFloor,
  CompanyKey,
  type Headquarters,
  OriginalBuilding,
  type Visiting,
} from "../api/companies.ts";
import { Events } from "../events/store.ts";
import { PlayerUuid } from "../wire.ts";

const SavedPlan = Schema.Union([Building, OriginalBuilding]);
function surveyed(plan: typeof SavedPlan.Type): plan is typeof Building.Type {
  return plan.rooms[0]?.plot !== undefined;
}

const Stored = Schema.Struct({
  id: Schema.Int,
  founder: PlayerUuid,
  rev: Schema.Int,
  building: Schema.NullOr(Schema.fromJsonString(SavedPlan)),
  roster: Schema.fromJsonString(Schema.Array(Schema.Struct({ player: PlayerUuid, joined: Schema.BooleanFromBit }))),
});

interface Refusal {
  readonly refused: keyof typeof COMPANY_ERRORS | keyof typeof CONFLICTS;
}
type Reply = { readonly hq: Headquarters | null } | Refusal;
const denied: Refusal = { refused: "no_access" };
const away = { hq: null };

// Only active offices keep a decoded plan. Footsteps are ephemeral and
// never touch a save, an event stream or a company's revision.
const quietAfter = 5000;
interface InUse {
  readonly hq: Headquarters;
  readonly guests: Map<PlayerId, { at: Visit; until: number }>;
  until: number;
}

export class Companies extends Context.Service<
  Companies,
  {
    readonly keys: (player: PlayerId) => Effect.Effect<readonly (typeof CompanyKey.Type)[]>;
    readonly see: (player: PlayerId, id: number, rev: number) => Effect.Effect<Reply>;
    readonly visit: (
      player: PlayerId,
      id: number,
      spot: Visiting,
      now: number,
    ) => Effect.Effect<CompanyFloor | Refusal>;
    readonly change: (player: PlayerId, order: CompanyBody, now: number) => Effect.Effect<Reply>;
  }
>()("leaf/Companies") {
  static readonly layer = Layer.effect(
    Companies,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const events = yield* Events;
      const keys = SqlSchema.findAll({
        Request: Schema.String,
        Result: CompanyKey,
        execute: (player) => sql`
        SELECT id, founder, 'founder' AS role FROM works_companies WHERE founder = ${player}
        UNION ALL
        SELECT c.id, c.founder, CASE r.joined WHEN 1 THEN 'employee' ELSE 'invited' END AS role
        FROM works_roster r JOIN works_companies c ON c.id = r.company WHERE r.player_id = ${player}
        ORDER BY id
      `,
      });
      const read = SqlSchema.findOneOption({
        Request: Schema.Struct({ player: Schema.String, id: Schema.Int, rev: Schema.Int, minimum: Schema.Int }),
        Result: Stored,
        execute: ({ player, id, rev, minimum }) => sql`
        SELECT id, rev, founder, CASE WHEN rev <> ${rev} THEN building END AS building,
          CASE WHEN rev = ${rev} THEN '[]' ELSE (
            SELECT json_group_array(json_object('player', player_id, 'joined', joined))
            FROM works_roster WHERE company = c.id
          ) END AS roster
        FROM works_companies c WHERE id = ${id} AND (
          founder = ${player} OR EXISTS (
            SELECT 1 FROM works_roster WHERE company = c.id AND player_id = ${player} AND joined >= ${minimum}
          )
        )
      `,
      });
      const home = SqlSchema.findOneOption({
        Request: Schema.String,
        Result: Schema.Struct({ site: Schema.Int }),
        execute: (player) => sql`SELECT site FROM world_homes WHERE player_id = ${player}`,
      });
      const found = SqlSchema.findOne({
        Request: Schema.Struct({ player: Schema.String, now: Schema.Int }),
        Result: Schema.Struct({ id: Schema.Int }),
        execute: ({ player, now }) => sql`
        INSERT INTO works_companies (founder,building,founded_at)
        VALUES (${player},${JSON.stringify(headquarters())},${now}) RETURNING id
      `,
      });
      const see = Effect.fnUntraced(function* (player: PlayerId, id: number, rev: number, minimum = 1) {
        const result = yield* read({ player, id, rev, minimum });
        if (Option.isNone(result)) return denied;
        const { building, ...data } = result.value;
        if (!building) return away;
        return { hq: { ...data, building: surveyed(building) ? building : survey(building.rooms) } };
      });

      const active = new Map<number, InUse>();
      const visit = Effect.fnUntraced(function* (player: PlayerId, id: number, spot: Visiting, now: number) {
        for (const [key, room] of active) if (room.until <= now) active.delete(key);
        const cached = active.get(id);
        // Even a visit to an unchanged room checks membership in SQLite.
        const result = yield* see(player, id, cached?.hq.rev ?? 0);
        if ("refused" in result) return denied;
        const hq = result.hq ?? cached?.hq;
        if (!hq) return denied;
        const guests = cached?.guests ?? new Map<PlayerId, { at: Visit; until: number }>();
        const { room, x, y } = spot;
        const at = { room, x, y };
        const until = now + quietAfter;
        if (canStand(hq.building, at)) guests.set(player, { at, until });
        else guests.delete(player);
        const here: CompanyFloor["here"][number][] = [];
        for (const [guest, place] of guests) {
          if (
            place.until <= now ||
            (result.hq &&
              ((guest !== hq.founder && !hq.roster.some((r) => r.joined && r.player === guest)) ||
                !canStand(hq.building, place.at)))
          )
            guests.delete(guest);
          else if (guest !== player) here.push({ player: guest, ...place.at });
        }
        active.set(id, { hq, guests, until });
        return { hq: spot.rev === hq.rev ? null : hq, here };
      });
      const change = Effect.fnUntraced(function* (player: PlayerId, order: CompanyBody, now: number) {
        if (order.action === "found") {
          const owned = (yield* keys(player)).find((key) => key.role === "founder");
          if (owned) return yield* see(player, owned.id, 0);
          if (Option.isNone(yield* home(player))) return { refused: "no_home" } as const;
          const { id } = yield* found({ player, now });
          return yield* see(player, id, 0);
        }

        const { id } = order;
        const answering = order.action === "join" || order.action === "decline";
        const result = yield* see(player, id, 0, answering ? 0 : 1);
        if ("refused" in result || !result.hq) return denied;
        const hq = result.hq;
        const why = mayChange(hq, player, order);
        if (why) return { refused: why };

        if (order.action === "edit") {
          const building = arrange(hq.building, order.change);
          if (typeof building === "string") return { refused: building };
          yield* sql`UPDATE works_companies SET rev = rev + 1, building = ${JSON.stringify(building)} WHERE id = ${id}`;
          return { hq: { ...hq, building, rev: hq.rev + 1 } };
        }
        switch (order.action) {
          case "invite":
            if (Option.isNone(yield* home(order.player))) return { refused: "no_neighbour" } as const;
            yield* sql`INSERT INTO works_roster (company,player_id,joined) VALUES (${id},${order.player},0)`;
            yield* events.insert(
              order.player,
              { type: "company_invited", data: { company: id, founder: player } },
              now,
            );
            break;
          case "join":
            yield* sql`UPDATE works_roster SET joined = 1 WHERE company = ${id} AND player_id = ${player}`;
            yield* events.insert(hq.founder, { type: "company_joined", data: { company: id, player } }, now);
            break;
          case "decline":
          case "leave":
          case "dismiss": {
            const member = order.action === "dismiss" ? order.player : player;
            yield* sql`DELETE FROM works_roster WHERE company = ${id} AND player_id = ${member}`;
            break;
          }
        }
        yield* sql`UPDATE works_companies SET rev = rev + 1 WHERE id = ${id}`;
        if (order.action === "leave" || order.action === "decline") return away;
        return yield* see(player, id, 0);
      });
      return Companies.of({
        keys: (player) => keys(player).pipe(Effect.orDie),
        see: (player, id, rev) => see(player, id, rev).pipe(Effect.orDie),
        visit: (player, id, spot, now) => visit(player, id, spot, now).pipe(Effect.orDie),
        // Check the roster and revision under the same lock as the write, including the invitation event.
        change: (player, order, now) => change(player, order, now).pipe(sql.withTransaction, Effect.orDie),
      });
    }),
  );
}

/** Keep every office after an account link. Where both players were on the
 * roster, an accepted invitation takes precedence and a founder needs no seat. */
export function moveCompanies(sql: SqlClient.SqlClient, from: PlayerId, into: PlayerId) {
  return Effect.gen(function* () {
    yield* sql`
      UPDATE works_companies SET rev = rev + 1 WHERE founder = ${from}
      OR id IN (SELECT company FROM works_roster WHERE player_id = ${from})
    `;
    yield* sql`UPDATE works_companies SET founder = ${into} WHERE founder = ${from}`;
    yield* sql`
      INSERT INTO works_roster (company,player_id,joined)
      SELECT company,${into},joined FROM works_roster WHERE player_id = ${from}
      ON CONFLICT(company,player_id) DO UPDATE SET joined = max(joined,excluded.joined)
    `;
    yield* sql`
      DELETE FROM works_roster WHERE player_id = ${from}
      OR (player_id = ${into} AND company IN (SELECT id FROM works_companies WHERE founder = ${into}))
    `;
  });
}

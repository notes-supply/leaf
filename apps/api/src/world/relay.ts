/**
 * Every Works yard of before the world laid again round what it built (12-10, `relaid` in `land.ts`): on its home site's
 * land where it holds one; a yard with no home housed first, on the home suggested for it that has room (`houseFor`), taken in
 * the same transaction; and only where no free home fits it, on ground of its own off the world. A sweep does a few yards at a time off the request
 * path (`sweep`, every few seconds); a yard opened before its turn is laid again first (`due`). Each re-lay is one
 * placing in the yard's lane, and in its transaction the yard's text as it stood is kept (`works_relaid`), so it can be
 * put back by hand. Counted in `leaf_works_relaid_total` by result (`relaid`, `housed`, `off_world`, or why not), and
 * `leaf_works_old_yards` says how many are left.
 */
import type { PlayerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { Clock, Context, Effect, Layer, Metric, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { worksOldYards, worksRelaid } from "../metrics.ts";
import { GAMES } from "../play/games.ts";
import { Play, type Playing, Unheld } from "../play/service.ts";
import { PlayStore } from "../play/store.ts";
import { PlayerUuid } from "../wire.ts";
import { WorldClaims } from "./claims.ts";
import { type Home, houseFor, landsOf, preWorld, relaid } from "./land.ts";
import { WorldRegions } from "./regions.ts";

/** Pieces of a kind given back as a yard was laid again, by the kind's name. */
export interface Given {
  readonly piece: string;
  readonly count: number;
}

/** The pieces given back as kept, or none for what does not read as them. */
function returnedOf(text: string | undefined): Given[] {
  try {
    const v: unknown = JSON.parse(text ?? "[]");
    return Array.isArray(v)
      ? v.flatMap((g: unknown) =>
          typeof g === "object" &&
          g !== null &&
          typeof Reflect.get(g, "piece") === "string" &&
          typeof Reflect.get(g, "count") === "number"
            ? [{ piece: String(Reflect.get(g, "piece")), count: Number(Reflect.get(g, "count")) }]
            : [],
        )
      : [];
  } catch {
    return [];
  }
}

/** Yards a sweep lays again, at most. */
export const RELAYS_A_RUN = 4;

const Row = Schema.Struct({ playerId: PlayerUuid, guest: Schema.Int });

export class Relays extends Context.Service<
  Relays,
  {
    /** Lays the player's yard again now, if it is of before the world and this Leaf has not looked at it yet. */
    readonly due: (playing: Playing) => Effect.Effect<void>;
    /** Lays a few yards of before the world again; "idle" when none is left to look at. */
    readonly sweep: Effect.Effect<"done" | "idle">;
    /** Whether Leaf picked the player's home as it laid their yard again, and the pieces it gave back. */
    readonly housed: (
      player: PlayerId,
    ) => Effect.Effect<{ readonly picked: boolean; readonly returned: readonly Given[] }>;
  }
>()("leaf/Relays") {
  static readonly layer = Layer.effect(
    Relays,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const claims = yield* WorldClaims;
      const regions = yield* WorldRegions;
      const play = yield* Play;
      const store = yield* PlayStore;
      /** Players this Leaf has looked at: laid again, found of the world already, or refused (said once, in the count). */
      const looked = new Set<PlayerId>();
      /** Players whose yard is of before the world and could not be laid again. */
      const stuck = new Set<PlayerId>();
      const works = SqlSchema.findAll({
        Request: Schema.Void,
        Result: Row,
        execute: () =>
          sql`SELECT player_id AS playerId, guest FROM play_state WHERE game = 'works' AND player_id NOT IN (SELECT player_id FROM works_relaid)`,
      });
      const kept = (player: PlayerId, state: string, housed: boolean, returned: string, at: number) =>
        sql`INSERT INTO works_relaid (player_id, state, housed, returned, at) VALUES (${player}, ${state}, ${housed ? 1 : 0}, ${returned}, ${at}) ON CONFLICT (player_id) DO NOTHING`.pipe(
          Effect.asVoid,
          Effect.orDie,
        );
      const due = (playing: Playing) =>
        Effect.gen(function* () {
          const player = playing.playerId;
          const country = regions.now();
          if (looked.has(player) || country === null) return;
          looked.add(player);
          const stored = yield* store.read(player, GAMES.works.id);
          if (Option.isNone(stored)) return;
          const text = stored.value.state;
          const bodies = yield* store.lands(F.landsNamed(text));
          const y = F.decode(text, landsOf(text, bodies));
          if (y === null || !preWorld(y)) return;
          const mine = yield* claims.mine(player);
          // A home site as its land is made: its region's ground, the site in that region's tiles.
          const homeOf = (id: number): Home | null => {
            const sited = regions.site(id);
            if (sited === undefined) return null;
            const { ground, site } = regions.ground(sited);
            return { ground, site, place: sited.place };
          };
          // A yard with no home is housed: the home suggested for what it needs that has room for it (`houseFor`), taken
          // in the re-lay's transaction.
          const taken = new Set((yield* claims.all).map((c) => c.site));
          const picked =
            mine === null
              ? houseFor(
                  country.world,
                  (s) => homeOf(s.id),
                  text,
                  bodies,
                  (s) => taken.has(s.id),
                )?.site
              : undefined;
          const site = mine ?? picked?.id ?? null;
          const home = site === null ? null : homeOf(site);
          const now = yield* Clock.currentTimeMillis;
          let was = "";
          let returned: readonly F.Returned[] = [];
          const hold = Effect.gen(function* () {
            if (picked !== undefined) {
              const is = yield* claims.hold(player, picked.id, now);
              if (is !== "held") return yield* new Unheld({ code: is, why: "That home was taken meanwhile" });
            }
            const back = returned.map((r) => ({ piece: F.KINDS[r.kind] ?? "piece", count: r.count }));
            yield* kept(player, was, picked !== undefined, JSON.stringify(back), now);
          });
          const placed = yield* play.place(
            playing,
            GAMES.works,
            (standing, records) => {
              was = standing;
              const laid = relaid(home, standing, records);
              if (!("refused" in laid)) returned = laid.returned ?? [];
              return laid;
            },
            hold,
          );
          if (picked !== undefined) yield* claims.recount;
          const result =
            placed.status === "placed"
              ? home === null
                ? "off_world"
                : picked !== undefined
                  ? "housed"
                  : "relaid"
              : placed.status === "refused"
                ? placed.code
                : "unreadable";
          if (placed.status === "placed") stuck.delete(player);
          else stuck.add(player);
          yield* Metric.update(worksRelaid({ result }), 1);
          if (placed.status !== "placed")
            yield* Effect.logWarning("works_relay_refused").pipe(Effect.annotateLogs({ result }));
        });

      /** Whether Leaf picked the player's home as it laid their yard again, and the pieces it gave back (said once by the page). */
      const housed = (player: PlayerId) =>
        sql<{
          readonly housed: number;
          readonly returned: string;
        }>`SELECT housed, returned FROM works_relaid WHERE player_id = ${player}`.pipe(
          Effect.map((rows) => ({ picked: rows[0]?.housed === 1, returned: returnedOf(rows[0]?.returned) })),
          Effect.orDie,
        );

      const sweep = Effect.gen(function* () {
        const rows = yield* works(undefined).pipe(Effect.orDie);
        const next = rows.filter((r) => !looked.has(r.playerId)).slice(0, RELAYS_A_RUN);
        for (const r of next) yield* due({ playerId: r.playerId, guest: r.guest === 1 });
        const unlooked = rows.filter((r) => !looked.has(r.playerId)).length;
        yield* Metric.update(worksOldYards, unlooked + stuck.size);
        return next.length > 0 ? ("done" as const) : ("idle" as const);
      });

      return { due, sweep, housed };
    }),
  );
}

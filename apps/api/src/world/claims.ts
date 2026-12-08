import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type { PlayerId } from "@sequoia-leaf/core";
import { readWorld, type Site } from "@sequoia-leaf/world";
import { Context, Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { PlayerUuid } from "../wire.ts";

/** One move a minute: a holder comes to another site no sooner than this after coming to theirs. */
export const MOVE_EVERY_MS = 60_000;

/** What a claim came to: the site held, or why not, changing nothing. */
export type Claimed =
  | { readonly is: "held"; readonly site: number }
  | { readonly is: "taken" | "no_such_site" | "outpost" }
  | { readonly is: "too_soon"; readonly seconds: number };

const Claim = Schema.Struct({ site: Schema.Int, playerId: PlayerUuid });
const Held = Schema.Struct({ site: Schema.Int, movedAt: Schema.Int });

/** The world's sites by id, from world.json, read once as Leaf starts. */
function worldSites(): ReadonlyMap<number, Site["kind"]> {
  const file = fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json"));
  return new Map(readWorld(readFileSync(file, "utf8")).sites.map((s) => [s.id, s.kind]));
}

/**
 * Who holds which home site of the world (`world_homes`). The database holds the two rules (a site
 * has one holder, a player one site); each command is one transaction, and Leaf's one connection
 * does them one at a time. A database failure is a defect.
 */
export class WorldClaims extends Context.Service<
  WorldClaims,
  {
    /** Every claim, by site. */
    readonly all: Effect.Effect<readonly (typeof Claim.Type)[]>;
    /** Takes `site` for a player who holds none, or moves theirs to it. */
    readonly claim: (player: PlayerId, site: number, now: number) => Effect.Effect<Claimed>;
    /** Gives up the player's site, if they hold one. */
    readonly giveUp: (player: PlayerId) => Effect.Effect<void>;
  }
>()("leaf/WorldClaims") {
  static readonly layer = Layer.effect(
    WorldClaims,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const sites = worldSites();
      const all = SqlSchema.findAll({
        Request: Schema.Void,
        Result: Claim,
        execute: () => sql`SELECT site, player_id AS playerId FROM world_homes ORDER BY site`,
      })(undefined).pipe(Effect.orDie);
      const heldBy = SqlSchema.findOneOption({
        Request: Schema.String,
        Result: Held,
        execute: (player) => sql`SELECT site, moved_at AS movedAt FROM world_homes WHERE player_id = ${player}`,
      });
      const write = (player: PlayerId, site: number, now: number) =>
        Effect.gen(function* () {
          const mine = yield* heldBy(player);
          if (Option.isSome(mine) && mine.value.site === site) return { is: "held", site } satisfies Claimed;
          if ((yield* sql`SELECT 1 FROM world_homes WHERE site = ${site}`).length > 0)
            return { is: "taken" } satisfies Claimed;
          if (Option.isNone(mine)) {
            yield* sql`INSERT INTO world_homes (site, player_id, moved_at) VALUES (${site}, ${player}, ${now})`;
            return { is: "held", site } satisfies Claimed;
          }
          const wait = mine.value.movedAt + MOVE_EVERY_MS - now;
          if (wait > 0) return { is: "too_soon", seconds: Math.ceil(wait / 1000) } satisfies Claimed;
          // One statement: the old site is free as the new one is held, never both nor neither.
          yield* sql`UPDATE world_homes SET site = ${site}, moved_at = ${now} WHERE player_id = ${player}`;
          return { is: "held", site } satisfies Claimed;
        }).pipe(sql.withTransaction, Effect.orDie);
      return WorldClaims.of({
        all,
        claim: (player, site, now) => {
          const kind = sites.get(site);
          if (kind === undefined) return Effect.succeed({ is: "no_such_site" });
          return kind === "home" ? write(player, site, now) : Effect.succeed({ is: "outpost" });
        },
        giveUp: (player) => sql`DELETE FROM world_homes WHERE player_id = ${player}`.pipe(Effect.asVoid, Effect.orDie),
      });
    }),
  );
}

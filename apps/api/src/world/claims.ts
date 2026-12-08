import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type { PlayerId } from "@sequoia-leaf/core";
import { readWorld, type Site } from "@sequoia-leaf/world";
import { Context, Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AppConfig } from "../config.ts";
import { PlayerUuid } from "../wire.ts";

/** What a claim came to: the site held, or why not, changing nothing. */
export type Claimed =
  { readonly is: "held"; readonly site: number } | { readonly is: "taken" | "no_such_site" | "outpost" };

const Claim = Schema.Struct({ site: Schema.Int, playerId: PlayerUuid, rev: Schema.Int });
/** The yard on a held site as stored: its `rev` and text, or none (0 and null) for a holder who has no Works yard yet. */
const Kept = Schema.Struct({ playerId: PlayerUuid, rev: Schema.Int, state: Schema.NullOr(Schema.String) });

/** A held site's yard as kept, or why there is none. */
export type Standing =
  | { readonly is: "no_such_site" }
  | { readonly is: "not_held" }
  | { readonly is: "held"; readonly playerId: PlayerId; readonly rev: number; readonly state: string | null };
const Held = Schema.Struct({ site: Schema.Int });

/** Where world.json is: the world package's, unless a test gives another. */
export const WorldFile = Context.Reference<string>("leaf/WorldFile", {
  defaultValue: () => fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")),
});

/** The world's sites by id, from world.json. */
const worldSites = (file: string): ReadonlyMap<number, Site["kind"]> =>
  new Map(readWorld(readFileSync(file, "utf8")).sites.map((s) => [s.id, s.kind]));

/**
 * Who holds which home site of the world (`world_homes`). The database holds the two rules (a site
 * has one holder, a player one site); each command is one transaction, and Leaf's one connection
 * does them one at a time. A database failure is a defect.
 */
export class WorldClaims extends Context.Service<
  WorldClaims,
  {
    /** Every claim, by site, with its holder's Works `rev` (0 for none yet). */
    readonly all: Effect.Effect<readonly (typeof Claim.Type)[]>;
    /** The yard of whoever holds `site`, as stored: a read, never a write. */
    readonly yard: (site: number) => Effect.Effect<Standing>;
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
      // Read as Leaf starts only while open: a shut world never stops it starting, an open one with no file does.
      const sites = (yield* AppConfig).worldOpen ? worldSites(yield* WorldFile) : new Map<number, Site["kind"]>();
      const all = SqlSchema.findAll({
        Request: Schema.Void,
        Result: Claim,
        execute: () => sql`
          SELECT h.site, h.player_id AS playerId, coalesce(s.rev, 0) AS rev
          FROM world_homes h LEFT JOIN play_state s ON s.player_id = h.player_id AND s.game = 'works'
          ORDER BY h.site
        `,
      })(undefined).pipe(Effect.orDie);
      const keptOn = SqlSchema.findOneOption({
        Request: Schema.Int,
        Result: Kept,
        execute: (site) => sql`
          SELECT h.player_id AS playerId, coalesce(s.rev, 0) AS rev, s.state
          FROM world_homes h LEFT JOIN play_state s ON s.player_id = h.player_id AND s.game = 'works'
          WHERE h.site = ${site}
        `,
      });
      const heldBy = SqlSchema.findOneOption({
        Request: Schema.String,
        Result: Held,
        execute: (player) => sql`SELECT site FROM world_homes WHERE player_id = ${player}`,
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
        yard: (site) =>
          sites.has(site)
            ? keptOn(site).pipe(
                Effect.map(
                  Option.match({
                    onNone: (): Standing => ({ is: "not_held" }),
                    onSome: (k): Standing => ({ is: "held", ...k }),
                  }),
                ),
                Effect.orDie,
              )
            : Effect.succeed({ is: "no_such_site" }),
      });
    }),
  );
}

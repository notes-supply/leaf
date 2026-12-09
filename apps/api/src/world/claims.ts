import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type { PlayerId } from "@sequoia-leaf/core";
import type { WorldGround } from "@sequoia-leaf/country/world";
import { landsNamed } from "@sequoia-leaf/factory";
import { readWorld, type Site } from "@sequoia-leaf/world";
import { Context, Effect, Layer, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AppConfig } from "../config.ts";
import { PlayerUuid } from "../wire.ts";
import { worldGround } from "./land.ts";

/** What a claim came to: the site held, or why not, changing nothing. */
export type Claimed =
  { readonly is: "held"; readonly site: number } | { readonly is: "taken" | "gone" | "no_such_site" | "outpost" };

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

/** A site of the world and its place in world.json's `sites` (sites.png names it so). */
export interface Sited {
  readonly site: Site;
  readonly place: number;
}

/** The world's sites by id, from world.json, and its size. */
function worldSites(file: string): { readonly size: number; readonly sites: ReadonlyMap<number, Sited> } {
  const world = readWorld(readFileSync(file, "utf8"));
  return { size: world.size, sites: new Map(world.sites.map((site, place) => [site.id, { site, place }])) };
}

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
    /** Gives up the player's site, if they hold one; never once their yard stands on its site's land (`settled`). */
    readonly giveUp: (player: PlayerId) => Effect.Effect<"given_up" | "settled">;
    /** A site of the world, while it is open. */
    readonly site: (site: number) => Sited | undefined;
    /** The world's ground and heights, read as Leaf starts while open; null while shut. */
    readonly ground: WorldGround | null;
    /** The site the player holds, if any. */
    readonly mine: (player: PlayerId) => Effect.Effect<number | null>;
    /**
     * Takes `site` for a player or moves theirs to it, as `claim`, for a placing's transaction: `taken` where another
     * holds it, `gone` for a player taken into another since (`merges`).
     */
    readonly hold: (player: PlayerId, site: number, now: number) => Effect.Effect<"held" | "taken" | "gone">;
  }
>()("leaf/WorldClaims") {
  static readonly layer = Layer.effect(
    WorldClaims,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      // Read as Leaf starts only while open: a shut world never stops it starting, an open one with no file does.
      const read = (yield* AppConfig).worldOpen ? worldSites(yield* WorldFile) : null;
      const sites = read?.sites ?? new Map<number, Sited>();
      const ground = read === null ? null : worldGround(read.size);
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
          // A player taken into another (`merges`) holds nothing again: a claim begun before the merge finds it here.
          if ((yield* sql`SELECT 1 FROM merges WHERE from_id = ${player}`).length > 0)
            return { is: "gone" } satisfies Claimed;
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
          const kind = sites.get(site)?.site.kind;
          if (kind === undefined) return Effect.succeed({ is: "no_such_site" });
          return kind === "home" ? write(player, site, now) : Effect.succeed({ is: "outpost" });
        },
        // The check and the giving up in one transaction; Leaf runs it in the yard's lane (`Play.inLane`), so no placing
        // comes between them either.
        giveUp: (player) =>
          Effect.gen(function* () {
            const [yard] = yield* sql<{
              state: string;
            }>`SELECT state FROM play_state WHERE player_id = ${player} AND game = 'works'`;
            if (yard !== undefined && landsNamed(yard.state).length > 0) return "settled" as const;
            yield* sql`DELETE FROM world_homes WHERE player_id = ${player}`;
            return "given_up" as const;
          }).pipe(sql.withTransaction, Effect.orDie),
        site: (site) => sites.get(site),
        ground,
        mine: (player) =>
          heldBy(player).pipe(Effect.map(Option.match({ onNone: () => null, onSome: (h) => h.site })), Effect.orDie),
        hold: (player, site, now) => Effect.map(write(player, site, now), (did) => did.is),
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

/**
 * The country's sites taken (`world_claims`, migration 55, `docs/COUNTRY.md` 8): one owner a site,
 * one home a player. A claim is kept in the yard's one transaction with its land record and the yard
 * placed there (`homes.ts`); the room is told it as a mark (`marks.ts`). A database failure is a defect.
 */
import type { PlayerId } from "@sequoia-leaf/core";
import { Context, Effect, Layer, type Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { PlayerUuid } from "../wire.ts";

/** A claim as kept: the site, whose it is and as what, its town, box and gate in tiles, its land record and when it was taken. */
export const Claim = Schema.Struct({
  site: Schema.Number,
  playerId: PlayerUuid,
  kind: Schema.Literals(["home", "outpost", "estate"]),
  town: Schema.Int,
  x: Schema.Int,
  y: Schema.Int,
  w: Schema.Int,
  h: Schema.Int,
  gateX: Schema.Int,
  gateY: Schema.Int,
  landId: Schema.String,
  takenAt: Schema.Int,
  /** When the home was moved to this site (migration 56); null for one taken first. */
  movedAt: Schema.NullOr(Schema.Int),
});
export type Claim = typeof Claim.Type;

/** What keeping a claim came to: kept, or not, the site being somebody's or the player having a home. */
export type Kept = "kept" | "site_taken" | "has_home";

export class Claims extends Context.Service<
  Claims,
  {
    /** Every claim. */
    readonly all: Effect.Effect<readonly Claim[]>;
    /** The claims of a town. */
    readonly ofTown: (town: number) => Effect.Effect<readonly Claim[]>;
    /** A player's home, if they have one. */
    readonly homeOf: (player: PlayerId) => Effect.Effect<Option.Option<Claim>>;
    /** The claim of a site, if it is somebody's. */
    readonly ofSite: (site: number) => Effect.Effect<Option.Option<Claim>>;
    /** The claim whose yard stands on a land record, if any. */
    readonly onLand: (landId: string) => Effect.Effect<Option.Option<Claim>>;
    /** Keeps a claim, unless its site is somebody's or it is a home and its player has one: meant for the yard's transaction. */
    readonly keep: (claim: Claim) => Effect.Effect<Kept>;
    /**
     * Moves a player's home: lets go of their claim of `from` and keeps `claim`, unless its site is
     * somebody's (then nothing changes, as the caller's transaction is undone): meant for the yard's transaction.
     */
    readonly move: (from: number, claim: Claim) => Effect.Effect<Kept>;
    /** Lets go of a player's outpost on a site: meant for the yard's transaction. Says whether there was one. */
    readonly release: (site: number, player: PlayerId) => Effect.Effect<boolean>;
  }
>()("leaf/Claims") {
  static readonly layer = Layer.effect(
    Claims,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const columns = sql`
        site, player_id AS playerId, kind, town, x, y, w, h, gate_x AS gateX, gate_y AS gateY,
        land_id AS landId, taken_at AS takenAt, moved_at AS movedAt
      `;
      const all = SqlSchema.findAll({
        Request: Schema.Void,
        Result: Claim,
        execute: () => sql`SELECT ${columns} FROM world_claims ORDER BY site`,
      });
      const ofTown = SqlSchema.findAll({
        Request: Schema.Int,
        Result: Claim,
        execute: (town) => sql`SELECT ${columns} FROM world_claims WHERE town = ${town} ORDER BY site`,
      });
      const homeOf = SqlSchema.findOneOption({
        Request: Schema.String,
        Result: Claim,
        execute: (player) => sql`SELECT ${columns} FROM world_claims WHERE player_id = ${player} AND kind = 'home'`,
      });
      const ofSite = SqlSchema.findOneOption({
        Request: Schema.Number,
        Result: Claim,
        execute: (site) => sql`SELECT ${columns} FROM world_claims WHERE site = ${site}`,
      });
      const onLand = SqlSchema.findOneOption({
        Request: Schema.String,
        Result: Claim,
        execute: (land) =>
          sql`SELECT ${columns} FROM world_claims WHERE land_id = ${land} ORDER BY taken_at DESC LIMIT 1`,
      });
      const keep = (c: Claim) =>
        Effect.gen(function* () {
          // Neither the site's key nor a player's one home may be taken twice: either way nothing is written.
          const written = yield* sql`
            INSERT INTO world_claims (site, player_id, kind, town, x, y, w, h, gate_x, gate_y, land_id, taken_at, moved_at)
            VALUES (${c.site}, ${c.playerId}, ${c.kind}, ${c.town}, ${c.x}, ${c.y}, ${c.w}, ${c.h},
              ${c.gateX}, ${c.gateY}, ${c.landId}, ${c.takenAt}, ${c.movedAt})
            ON CONFLICT DO NOTHING RETURNING site
          `;
          if (written.length > 0) return "kept" satisfies Kept;
          const taken = yield* sql`SELECT 1 FROM world_claims WHERE site = ${c.site}`;
          return (taken.length > 0 ? "site_taken" : "has_home") satisfies Kept;
        });
      return Claims.of({
        all: all().pipe(Effect.orDie),
        ofTown: (town) => ofTown(town).pipe(Effect.orDie),
        homeOf: (player) => homeOf(player).pipe(Effect.orDie),
        ofSite: (site) => ofSite(site).pipe(Effect.orDie),
        onLand: (land) => onLand(land).pipe(Effect.orDie),
        keep: (c) => keep(c).pipe(Effect.orDie),
        release: (site, player) =>
          sql`
            DELETE FROM world_claims WHERE site = ${site} AND player_id = ${player} AND kind = 'outpost' RETURNING site
          `.pipe(
            Effect.map((gone) => gone.length > 0),
            Effect.orDie,
          ),
        move: (from, c) =>
          Effect.andThen(
            sql`DELETE FROM world_claims WHERE site = ${from} AND player_id = ${c.playerId}`,
            keep(c),
          ).pipe(Effect.orDie),
      });
    }),
  );
}

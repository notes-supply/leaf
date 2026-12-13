import { type AccoladeId, type PlayerId, type WorldGiven, type YardWay } from "@sequoia-leaf/core";
import { landsNamed } from "@sequoia-leaf/factory";
import { edgeLength, route, townWays } from "@sequoia-leaf/world";
import { Context, Effect, Layer, Metric, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { worldHomes } from "../metrics.ts";
import { PlayerUuid } from "../wire.ts";
import { WorldRegions } from "./regions.ts";

export { type Sited, WorldFile } from "./regions.ts";

/** A claim, with its holder's Works `rev` and whether they hold the founder accolade, read with it as a name is. */
const Claim = Schema.Struct({
  site: Schema.Int,
  playerId: PlayerUuid,
  rev: Schema.Int,
  founder: Schema.BooleanFromBit,
  signTown: Schema.NullOr(Schema.Int),
  signShop: Schema.NullOr(Schema.Int),
});
/** The yard on a held site as stored: its `rev` and text, or none (0 and null) for a holder who has no Works yard yet. */
const Kept = Schema.Struct({ playerId: PlayerUuid, rev: Schema.Int, state: Schema.NullOr(Schema.String) });

/** A held site's yard as kept, or why there is none. */
export type Standing =
  | { readonly is: "no_such_site" }
  | { readonly is: "not_held" }
  | { readonly is: "held"; readonly playerId: PlayerId; readonly rev: number; readonly state: string | null };
const Held = Schema.Struct({ site: Schema.Int });
/** The box a yard kept where it stood, across and down, as it left (`world_stood`). */
const Stood = Schema.Struct({ w: Schema.Int, h: Schema.Int });
export type Stood = typeof Stood.Type;
/** A home a yard stood on and left, and the box it left with. */
export const StoodOn = Schema.Struct({ site: Schema.Int, w: Schema.Int, h: Schema.Int });
export type StoodOn = typeof StoodOn.Type;

/** An outpost the player holds, and since when. */
const Outpost = Schema.Struct({ site: Schema.Int, since: Schema.Int });
/** A held home's routes, to towns and between its holder's yards, as its postcard says them (`RouteCarts`). */
const Carted = Schema.Struct({ site: Schema.Int, postcard: Schema.String });
const CartsOf = Schema.fromJsonString(
  Schema.Struct({
    carts: Schema.Array(
      Schema.Struct({
        from: Schema.optionalKey(Schema.Int),
        town: Schema.optionalKey(Schema.Int),
        to: Schema.optionalKey(Schema.Int),
        length: Schema.Int,
        carts: Schema.Int,
        since: Schema.Number,
      }),
    ),
  }),
);
/** A route's carts from a held site, to a town or (`to`) another site of its holder's, as the map draws them. */
export type SiteCarts = {
  readonly site: number;
  readonly length: number;
  readonly carts: number;
  readonly since: number;
} & ({ readonly town: number } | { readonly to: number });

/**
 * A home's routes as the map draws them, from its postcard's (`RouteCarts`): each end a site of the world, the home's
 * own (`home`) where the postcard names none. A route between yards whose two ends are one is left out.
 */
export function siteCarts(home: number, carts: readonly (typeof CartsOf.Type)["carts"][number][]): SiteCarts[] {
  return carts.flatMap((c): SiteCarts[] => {
    const site = c.from ?? home;
    const run = { length: c.length, carts: c.carts, since: c.since };
    if (c.town !== undefined) return [{ site, town: c.town, ...run }];
    const to = c.to ?? home;
    return to === site ? [] : [{ site, to, ...run }];
  });
}

/**
 * Who holds which home site of the world (`world_homes`). The database holds the two rules (a site
 * has one holder, a player one site); each command is one transaction, and Leaf's one connection
 * does them one at a time. A database failure is a defect.
 */
export class WorldClaims extends Context.Service<
  WorldClaims,
  {
    /** Every claim, by site, with its holder's Works `rev` (0 for none yet) and whether they are a founder. */
    readonly all: Effect.Effect<readonly (typeof Claim.Type)[]>;
    /** The yard of whoever holds `site`, a home or an outpost, as stored: a read, never a write. */
    readonly yard: (site: number) => Effect.Effect<Standing>;
    /** Gives up the player's site, if they hold one; never once their yard stands on its site's land (`settled`). */
    readonly giveUp: (player: PlayerId) => Effect.Effect<"given_up" | "settled">;
    /** The site the player holds, if any. */
    readonly mine: (player: PlayerId) => Effect.Effect<number | null>;
    /** The towns as a yard on the site the player holds is told them: names, and roads from its gate (`townWays`); none for a player who holds none, or while shut. */
    readonly towns: (player: PlayerId) => Effect.Effect<WorldGiven | null>;
    /** The road from a site's gate to each town (`townWays`); none for no such site, or while shut. */
    readonly waysFrom: (site: number) => readonly (number | null)[] | null;
    /** Every held home's routes, to towns and between its holder's yards, as its postcard last said them: a read, never a write. */
    readonly carts: Effect.Effect<readonly SiteCarts[]>;
    /**
     * Takes `site` for a player who holds none or moves theirs to it, for a placing's transaction (`homes`, `take.ts`): `taken` where another
     * holds it, `gone` for a player taken into another since (`merges`). A move keeps the box its yard `left` the old home with
     * (`world_stood`), so the yard may come back to it (`stoodOf`).
     */
    readonly hold: (
      player: PlayerId,
      site: number,
      now: number,
      left?: Stood | null,
    ) => Effect.Effect<"held" | "taken" | "gone">;
    /** Each home the player's yard stood on and left, with the box it last left it with (`world_stood`), by site. */
    readonly stoodOf: (player: PlayerId) => Effect.Effect<readonly StoodOn[]>;
    /** Every held outpost gate (`world_outposts`), by site, with its holder's Works `rev` and whether they are a founder. */
    readonly outposts: Effect.Effect<readonly (typeof Claim.Type)[]>;
    /** The player's outposts, in the order taken, and since when each is held. */
    readonly outpostsOf: (player: PlayerId) => Effect.Effect<readonly (typeof Outpost.Type)[]>;
    /**
     * Holds outpost gate `site` for a player, in the transaction that writes their yard holding it (`world/outposts.ts`):
     * `taken` where it is held already, `gone` for a player taken into another since (`merges`).
     */
    readonly holdOutpost: (player: PlayerId, site: number, now: number) => Effect.Effect<"held" | "taken" | "gone">;
    /** Frees the player's outpost gate `site`, in the transaction that writes their yard without it: whether they held it. */
    readonly freeOutpost: (player: PlayerId, site: number) => Effect.Effect<boolean>;
    /** Counts the homes held again (`leaf_world_homes`): after a take, once the transaction that held it is over. */
    readonly recount: Effect.Effect<void>;
  }
>()("leaf/WorldClaims") {
  static readonly layer = Layer.effect(
    WorldClaims,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const regions = yield* WorldRegions;
      // Homes held, counted as Leaf starts and again after each claim and giving up, for opening day (`metrics.ts`).
      const recount = sql<{ readonly n: number }>`SELECT count(*) AS n FROM world_homes`.pipe(
        Effect.flatMap(([row]) => Metric.update(worldHomes, row?.n ?? 0)),
        Effect.orDie,
      );
      yield* recount;
      // Each site's roads to the towns of the world as grown so far, worked out the first time a yard on it is opened:
      // one search of the graph, kept until the world grows again.
      const waysOf = new Map<string, readonly (number | null)[]>();
      const waysFrom = (site: number): readonly (number | null)[] | null => {
        const country = regions.now();
        const sited = regions.site(site);
        if (country === null || sited === undefined) return null;
        const key = `${country.regions.length}:${site}`;
        const kept = waysOf.get(key);
        if (kept !== undefined) return kept;
        const made = townWays(country.world, sited.site.node).map((n) => (n === null ? null : Math.round(n)));
        waysOf.set(key, made);
        return made;
      };
      // The road between two sites' gates (the quickest way, `route`), in whole tiles: worked out once a pair, smaller site
      // first, so it is the one number either way, and kept until the world grows again; null where no road joins them.
      const roadsOf = new Map<string, number | null>();
      const roadBetween = (a: number, b: number): number | null => {
        const country = regions.now();
        const [x, y] = [regions.site(Math.min(a, b)), regions.site(Math.max(a, b))];
        if (country === null || x === undefined || y === undefined) return null;
        const key = `${country.regions.length}:${x.site.id}:${y.site.id}`;
        const kept = roadsOf.get(key);
        if (kept !== undefined) return kept;
        const way = route(country.world, x.site.node, y.site.node);
        let length = 0;
        for (const e of way ?? []) {
          const edge = country.world.edges[e];
          if (edge !== undefined) length += edgeLength(edge);
        }
        const tiles = Math.round(length);
        const made = way === null || tiles <= 0 ? null : tiles;
        roadsOf.set(key, made);
        return made;
      };
      /** The roads between a member's own yards' gates (`YardWay`): the home (null) and each outpost, every two a road joins. */
      const betweenOf = (home: number, outposts: readonly number[]): YardWay[] => {
        const yards = [{ site: null, at: home }, ...outposts.map((site) => ({ site, at: site }))];
        const ways: YardWay[] = [];
        for (const [i, a] of yards.entries())
          for (const b of yards.slice(i + 1)) {
            const length = roadBetween(a.at, b.at);
            if (length !== null) ways.push({ a: a.site, b: b.site, length });
          }
        return ways;
      };
      const carted = SqlSchema.findAll({
        Request: Schema.Void,
        Result: Carted,
        execute: () => sql`
          SELECT h.site, p.postcard FROM world_homes h
          JOIN play_postcards p ON p.player_id = h.player_id AND p.game = 'works'
          WHERE p.postcard LIKE '%"carts":%' ORDER BY h.site
        `,
      })(undefined).pipe(Effect.orDie);
      const decodeCarts = Schema.decodeUnknownOption(CartsOf);
      const carts = Effect.map(carted, (rows) =>
        rows.flatMap((row) =>
          Option.match(decodeCarts(row.postcard), {
            onNone: () => [],
            onSome: (card) => siteCarts(row.site, card.carts),
          }),
        ),
      );
      const all = SqlSchema.findAll({
        Request: Schema.Void,
        Result: Claim,
        execute: () => sql`
          SELECT h.site, h.player_id AS playerId, coalesce(s.rev, 0) AS rev, f.player_id IS NOT NULL AS founder,
            d.town AS signTown, d.shop AS signShop
          FROM world_homes h LEFT JOIN play_state s ON s.player_id = h.player_id AND s.game = 'works'
          LEFT JOIN awards f ON f.player_id = h.player_id AND f.id = ${"founder" satisfies AccoladeId}
          LEFT JOIN depot_sign d ON d.player_id = h.player_id
          ORDER BY h.site
        `,
      })(undefined).pipe(Effect.orDie);
      const outposts = SqlSchema.findAll({
        Request: Schema.Void,
        Result: Claim,
        execute: () => sql`
          SELECT o.site, o.player_id AS playerId, coalesce(s.rev, 0) AS rev, f.player_id IS NOT NULL AS founder,
            NULL AS signTown, NULL AS signShop
          FROM world_outposts o LEFT JOIN play_state s ON s.player_id = o.player_id AND s.game = 'works'
          LEFT JOIN awards f ON f.player_id = o.player_id AND f.id = ${"founder" satisfies AccoladeId}
          ORDER BY o.site
        `,
      })(undefined).pipe(Effect.orDie);
      const outpostsOf = SqlSchema.findAll({
        Request: Schema.String,
        Result: Outpost,
        execute: (player) =>
          sql`SELECT site, taken_at AS since FROM world_outposts WHERE player_id = ${player} ORDER BY taken_at, site`,
      });
      const holdOutpost = (player: PlayerId, site: number, now: number) =>
        Effect.gen(function* () {
          if ((yield* sql`SELECT 1 FROM merges WHERE from_id = ${player}`).length > 0) return "gone" as const;
          if ((yield* sql`SELECT 1 FROM world_outposts WHERE site = ${site}`).length > 0) return "taken" as const;
          yield* sql`INSERT INTO world_outposts (site, player_id, taken_at) VALUES (${site}, ${player}, ${now})`;
          return "held" as const;
        }).pipe(Effect.orDie);
      const freeOutpost = (player: PlayerId, site: number) =>
        sql<{ readonly site: number }>`
          DELETE FROM world_outposts WHERE site = ${site} AND player_id = ${player} RETURNING site
        `.pipe(
          Effect.map((rows) => rows.length > 0),
          Effect.orDie,
        );
      const keptOn = SqlSchema.findOneOption({
        Request: Schema.Int,
        Result: Kept,
        // A home's holder or an outpost's: one place to everyone, drawn from its owner's whole yard.
        execute: (site) => sql`
          SELECT h.player_id AS playerId, coalesce(s.rev, 0) AS rev, s.state
          FROM (
            SELECT site, player_id FROM world_homes WHERE site = ${site}
            UNION ALL SELECT site, player_id FROM world_outposts WHERE site = ${site}
          ) h LEFT JOIN play_state s ON s.player_id = h.player_id AND s.game = 'works'
        `,
      });
      const heldBy = SqlSchema.findOneOption({
        Request: Schema.String,
        Result: Held,
        execute: (player) => sql`SELECT site FROM world_homes WHERE player_id = ${player}`,
      });
      const stoodOf = SqlSchema.findAll({
        Request: Schema.String,
        Result: StoodOn,
        execute: (player) => sql`SELECT site, w, h FROM world_stood WHERE player_id = ${player} ORDER BY site`,
      });
      const write = (player: PlayerId, site: number, now: number, left: Stood | null = null) =>
        Effect.gen(function* () {
          // A player taken into another (`merges`) holds nothing again: a claim begun before the merge finds it here.
          if ((yield* sql`SELECT 1 FROM merges WHERE from_id = ${player}`).length > 0) return "gone" as const;
          const mine = yield* heldBy(player);
          if (Option.isSome(mine) && mine.value.site === site) return "held" as const;
          if ((yield* sql`SELECT 1 FROM world_homes WHERE site = ${site}`).length > 0) return "taken" as const;
          if (Option.isNone(mine)) {
            yield* sql`INSERT INTO world_homes (site, player_id, moved_at) VALUES (${site}, ${player}, ${now})`;
            return "held" as const;
          }
          // One statement: the old site is free as the new one is held, never both nor neither.
          yield* sql`UPDATE world_homes SET site = ${site}, moved_at = ${now} WHERE player_id = ${player}`;
          if (left !== null)
            yield* sql`
              INSERT INTO world_stood (player_id, site, w, h, at) VALUES (${player}, ${mine.value.site}, ${left.w}, ${left.h}, ${now})
              ON CONFLICT (player_id, site) DO UPDATE SET w = excluded.w, h = excluded.h, at = excluded.at
            `;
          return "held" as const;
        }).pipe(sql.withTransaction, Effect.orDie);
      return WorldClaims.of({
        all,
        outposts,
        outpostsOf: (player) => Effect.orDie(outpostsOf(player)),
        holdOutpost,
        freeOutpost,
        recount,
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
          }).pipe(sql.withTransaction, Effect.orDie, Effect.tap(recount)),
        mine: (player) =>
          heldBy(player).pipe(Effect.map(Option.match({ onNone: () => null, onSome: (h) => h.site })), Effect.orDie),
        hold: write,
        stoodOf: (player) => Effect.orDie(stoodOf(player)),
        waysFrom,
        carts,
        // Told as the yard opens, so a home moved or an outpost taken or given up is told anew at its next open.
        towns: (player) =>
          Effect.gen(function* () {
            const home = yield* heldBy(player);
            if (Option.isNone(home)) return null;
            const ways = waysFrom(home.value.site);
            if (ways === null) return null;
            const names = regions.now()?.world.towns.map((t) => t.name) ?? [];
            const posts = yield* outpostsOf(player);
            const between =
              posts.length === 0
                ? []
                : betweenOf(
                    home.value.site,
                    posts.map((o) => o.site),
                  );
            return between.length === 0 ? { names, ways } : ({ names, ways, between } satisfies WorldGiven);
          }).pipe(Effect.orDie),
        yard: (site) =>
          regions.site(site) !== undefined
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

/**
 * The world grows by itself (`WORLD_GROW`, while it is open): whenever its free homes or gates fall short, Leaf
 * makes the next region (`@sequoia-leaf/world/grow`) in a worker off the thread that serves, keeps it
 * (`WorldRegions.add`) and looks again. It looks as Leaf starts, after a home or gate is taken (`nudge`), and every ten minutes,
 * one region at a time; a member never waits for it, the reserve being there for them meanwhile.
 */
import { roomy, yardNeeds } from "@sequoia-leaf/country";
import { ESTATE_YARD, GREAT, type Site, TOWN_KINDS, type TownKind } from "@sequoia-leaf/world";
import { type Grown, regionOfSite, WORLD_SEED } from "@sequoia-leaf/world/regions";
import { Clock, Context, Duration, Effect, Layer, Metric, Option, Queue, Schema, Semaphore } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AppConfig } from "../config.ts";
import { worldGrowth } from "../metrics.ts";
import { PlayStore } from "../play/store.ts";
import { PlayerUuid } from "../wire.ts";
import { growInWorker, withGrower } from "../workers/growing.ts";
import { Estate } from "./estate.ts";
import { WorldRegions } from "./regions.ts";
import { worldSwitch } from "./switch.ts";

/**
 * The free homes the world keeps: homes a new yard fits, estates the largest yards there are fit, and great estates
 * (13-12, the lead: a grown region's, `GREAT`), where a yard several times today's largest has room to move.
 */
export const RESERVE = { homes: 40, estates: 4, great: GREAT.count, gates: 2 } as const;
/** The largest yard box a grown region makes room for: its largest stamp, 112 by 84, with 4 tiles clear all round. */
const LARGEST = { w: 120, h: 92 } as const;
/** How often Leaf looks besides; and the most regions one look grows before it looks again. */
const EVERY = Duration.minutes(10);
const MOST = 4;

/** Free homes by size, and free outpost gates by the kind of town whose seams they have. */
export interface Free {
  readonly homes: number;
  readonly estates: number;
  readonly estate: { readonly w: number; readonly h: number };
  readonly great: number;
  readonly gates: Readonly<Record<TownKind, number>>;
}
const emptyGates = (): Record<TownKind, number> => ({
  capital: 0,
  crossing: 0,
  harbour: 0,
  "wood-edge": 0,
  hills: 0,
  open: 0,
});
const wanted = (free: Free) => TOWN_KINDS.filter((kind) => free.gates[kind] < RESERVE.gates);
export const short = (free: Free): boolean =>
  free.homes < RESERVE.homes || free.estates < RESERVE.estates || free.great < RESERVE.great || wanted(free).length > 0;

/** Whether a home site is a great estate: a grown region's, its yard box the largest yard's (`ESTATE_YARD`, `GREAT`). */
export const isGreat = (w: Grown, site: Site): boolean =>
  (regionOfSite(w, site.id)?.region ?? 0) > 0 && site.yard.w >= ESTATE_YARD.w && site.yard.h >= ESTATE_YARD.h;

/**
 * The estate the reserve keeps free: as wide as the widest yard's need and as deep as the deepest's, so that one holds
 * any yard there is either way, no larger than a grown region makes room for. Never by area: a long yard and a deep one
 * each need their own side.
 */
export const estateBox = (needs: Iterable<{ readonly w: number; readonly h: number }>): Free["estate"] => {
  let [w, h] = [0, 0];
  for (const n of needs) [w, h] = [Math.max(w, n.w), Math.max(h, n.h)];
  return { w: Math.min(w, LARGEST.w), h: Math.min(h, LARGEST.h) };
};

const Held = Schema.Struct({ site: Schema.Int });

export class WorldGrowth extends Context.Service<
  WorldGrowth,
  {
    /** Asks Leaf to look at the reserve soon (after a home or gate is taken); returns at once. */
    readonly nudge: Effect.Effect<void>;
    /** The world's free homes and gates now. */
    readonly free: Effect.Effect<Free>;
    /** Looks at the reserve and grows the world until it is met, at most `MOST` regions: how many it grew. */
    readonly look: Effect.Effect<number>;
  }
>()("leaf/WorldGrowth") {
  static readonly layer = Layer.effect(
    WorldGrowth,
    Effect.gen(function* () {
      const { worldOpen, worldGrow } = yield* AppConfig;
      const sql = yield* SqlClient.SqlClient;
      const regions = yield* WorldRegions;
      const store = yield* PlayStore;
      const held = SqlSchema.findAll({
        Request: Schema.Void,
        Result: Held,
        execute: () => sql`SELECT site FROM world_homes`,
      })(undefined).pipe(Effect.orDie);
      const heldGates = SqlSchema.findOne({
        Request: Schema.Array(Schema.Int),
        Result: Schema.Struct({ n: Schema.Int }),
        execute: (ids) => sql`SELECT count(*) AS n FROM world_outposts WHERE ${sql.in("site", ids)}`,
      });
      const missing = SqlSchema.findAll({
        Request: Schema.Void,
        Result: Schema.Struct({ playerId: PlayerUuid }),
        execute: () => sql`SELECT player_id AS playerId FROM play_state WHERE game = 'works' AND estate_rev IS NOT rev`,
      })(undefined).pipe(Effect.orDie);
      const biggest = SqlSchema.findOne({
        Request: Schema.Void,
        Result: Estate,
        execute: () => sql`
          SELECT coalesce(max(estate_w), 0) AS w, coalesce(max(estate_h), 0) AS h
          FROM play_state WHERE game = 'works' AND estate_rev = rev
        `,
      })(undefined).pipe(Effect.orDie);
      const largest = Effect.gen(function* () {
        // Play writes the room with the state. Read older saves one by one in the
        // grower, outside a transaction. A newer save always wins the race.
        const old = yield* missing;
        if (old.length > 0) {
          yield* withGrower((worker) =>
            Effect.gen(function* () {
              for (const { playerId } of old) {
                const before = yield* store.read(playerId, "works");
                if (Option.isNone(before)) continue;
                const { state: text, rev } = before.value;
                const ids = yield* worker.LandIds({ text });
                const bodies = yield* store.lands(ids);
                const room = yield* worker.Measure({ text, bodies: [...bodies] });
                if (room === null) continue;
                yield* sql`
                  UPDATE play_state SET estate_w = ${room.w}, estate_h = ${room.h}, estate_rev = rev
                  WHERE game = 'works' AND player_id = ${playerId} AND rev = ${rev}
                `;
              }
            }),
          ).pipe(Effect.orDie);
        }
        return estateBox([yardNeeds(null).room, yield* biggest]);
      });
      const free = Effect.gen(function* () {
        const country = regions.now();
        const gates = emptyGates();
        if (country === null) return { homes: 0, estates: 0, estate: LARGEST, great: 0, gates };
        const taken = new Set((yield* held).map((h) => h.site));
        const estate = yield* largest;
        const homes = country.world.sites.filter((s) => s.kind === "home" && !taken.has(s.id));
        // The plan tells which gates a town sent out. Only counts come back from the holdings table.
        for (const kind of TOWN_KINDS) {
          const ids = country.world.sites
            .filter((s) => s.kind === "outpost" && country.world.towns[s.town]?.kind === kind)
            .map((s) => s.id);
          if (ids.length > 0) gates[kind] = ids.length - (yield* heldGates(ids).pipe(Effect.orDie)).n;
        }
        return {
          homes: homes.filter((s) => roomy(s, yardNeeds(null).room)).length,
          estates: homes.filter((s) => roomy(s, estate)).length,
          estate,
          great: homes.filter((s) => isGreat(country.world, s)).length,
          gates,
        };
      });
      const growOne = (gates: readonly TownKind[]) =>
        Effect.gen(function* () {
          const country = regions.now();
          if (country === null) return;
          const made = country.regions.map(({ text, ground, sites, height }) => ({ text, ground, sites, height }));
          const [took, grew] = yield* Effect.timed(growInWorker(WORLD_SEED, made, gates));
          const region = yield* regions.add(grew.region, yield* Clock.currentTimeMillis);
          yield* Metric.update(worldGrowth.seconds, Duration.toSeconds(took));
          yield* Metric.update(worldGrowth.core, grew.took > 0 ? grew.busy / grew.took : 0);
          yield* Effect.logInfo("The world grew a region", {
            region: region.file.region,
            cell: region.file.cell,
            report: grew.report,
            passed: grew.passed,
            core: grew.took > 0 ? grew.busy / grew.took : 0,
          });
        });
      // One look at a time, so no two grow the same next region.
      const one = yield* Semaphore.make(1);
      // A worker that fails, or a region that will not grow, is a fault of this look: the loop logs it and looks again.
      const look = Effect.gen(function* () {
        let grew = 0;
        while (grew < MOST && regions.now() !== null) {
          const left = yield* free;
          if (!short(left)) break;
          yield* growOne(wanted(left));
          grew++;
        }
        return grew;
      }).pipe(Effect.orDie, one.withPermits(1));
      // Off, nothing looks by itself: a look is only one asked for (a test, a tool).
      if (!worldOpen) return WorldGrowth.of({ nudge: Effect.void, free, look });
      // One look at a time: a nudge while one is waiting is the same nudge.
      const asked = yield* Queue.dropping<void>(1);
      const enabled = worldSwitch(sql, "WORLD_GROW", worldGrow);
      const safely = Effect.flatMap(enabled, (active) => (active ? look : Effect.succeed(0))).pipe(
        Effect.catchCause((cause) =>
          Effect.logError("The world could not grow a region (Leaf looks again later)", cause).pipe(
            Effect.andThen(Metric.update(worldGrowth.failed, 1)),
          ),
        ),
      );
      yield* Effect.forkScoped(
        Effect.forever(Queue.take(asked).pipe(Effect.timeoutOption(EVERY), Effect.andThen(safely))),
      );
      yield* Queue.offer(asked, undefined);
      return WorldGrowth.of({ nudge: Queue.offer(asked, undefined).pipe(Effect.asVoid), free, look });
    }),
  );
}

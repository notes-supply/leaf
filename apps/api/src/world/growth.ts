/**
 * The world grows by itself (`WORLD_GROW`, while it is open): whenever its free homes fall short of the reserve, Leaf
 * makes the next region (`@sequoia-leaf/world/grow`) in a worker off the thread that serves, keeps it
 * (`WorldRegions.add`) and looks again. It looks as Leaf starts, after each home taken (`nudge`), and every ten minutes,
 * one region at a time; a member never waits for it, the reserve being there for them meanwhile.
 */
import { roomy, yardNeeds } from "@sequoia-leaf/country";
import * as F from "@sequoia-leaf/factory";
import { ESTATE_YARD, GREAT, type Site } from "@sequoia-leaf/world";
import { type Grown, regionOfSite, WORLD_SEED } from "@sequoia-leaf/world/regions";
import { Clock, Context, Duration, Effect, Layer, Metric, Queue, Schema, Semaphore } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AppConfig } from "../config.ts";
import { worldGrowth } from "../metrics.ts";
import { PlayStore } from "../play/store.ts";
import { growInWorker } from "../workers/growing.ts";
import { landsOf } from "./land.ts";
import { WorldRegions } from "./regions.ts";
import { worldSwitch } from "./switch.ts";

/**
 * The free homes the world keeps: homes a new yard fits, estates the largest yards there are fit, and great estates
 * (13-12, the lead: a grown region's, `GREAT`), where a yard several times today's largest has room to move.
 */
export const RESERVE = { homes: 40, estates: 4, great: GREAT.count } as const;
/** The largest yard box a grown region makes room for: its largest stamp, 112 by 84, with 4 tiles clear all round. */
const LARGEST = { w: 120, h: 92 } as const;
/** How often Leaf looks besides; and the most regions one look grows before it looks again. */
const EVERY = Duration.minutes(10);
const MOST = 4;

/** The world's free homes: those a new yard fits, and those that fit an estate as large as the largest yard needs. */
export interface Free {
  readonly homes: number;
  readonly estates: number;
  readonly estate: { readonly w: number; readonly h: number };
  readonly great: number;
}
export const short = (free: Free): boolean =>
  free.homes < RESERVE.homes || free.estates < RESERVE.estates || free.great < RESERVE.great;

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
const Yard = Schema.Struct({ state: Schema.String });

export class WorldGrowth extends Context.Service<
  WorldGrowth,
  {
    /** Asks Leaf to look at the reserve soon (after a home is taken); returns at once. */
    readonly nudge: Effect.Effect<void>;
    /** The world's free homes now. */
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
      const yards = SqlSchema.findAll({
        Request: Schema.Void,
        Result: Yard,
        execute: () => sql`SELECT state FROM play_state WHERE game = 'works'`,
      })(undefined).pipe(Effect.orDie);
      // The box every yard there is fits, each yard's need read through `yardNeeds` alone.
      const largest = Effect.gen(function* () {
        const needs = [yardNeeds(null).room];
        for (const { state } of yield* yards) {
          const y = F.decode(state, landsOf(state, yield* store.lands(F.landsNamed(state))));
          if (y !== null) needs.push(yardNeeds(y).room);
        }
        return estateBox(needs);
      });
      const free = Effect.gen(function* () {
        const country = regions.now();
        if (country === null) return { homes: 0, estates: 0, estate: LARGEST, great: 0 };
        const taken = new Set((yield* held).map((h) => h.site));
        const estate = yield* largest;
        const homes = country.world.sites.filter((s) => s.kind === "home" && !taken.has(s.id));
        return {
          homes: homes.filter((s) => roomy(s, yardNeeds(null).room)).length,
          estates: homes.filter((s) => roomy(s, estate)).length,
          estate,
          great: homes.filter((s) => isGreat(country.world, s)).length,
        };
      });
      const growOne = Effect.gen(function* () {
        const country = regions.now();
        if (country === null) return;
        const made = country.regions.map(({ text, ground, sites, height }) => ({ text, ground, sites, height }));
        const [took, grew] = yield* Effect.timed(growInWorker(WORLD_SEED, made));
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
        while (grew < MOST && short(yield* free)) {
          yield* growOne;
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

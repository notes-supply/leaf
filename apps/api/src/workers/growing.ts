// The world's next region (`world/growth.ts`, `grower-served.ts`). A thread leaves some of the land maker's
// scratch space resident in the writer. Reap a fresh process for each region before releasing the land turn.
import { TOWN_KINDS, type TownKind } from "@sequoia-leaf/world";
import { Effect, Schema } from "effect";
import { Rpc, RpcClient, RpcGroup } from "effect/rpc";

import { Estate } from "../world/estate.ts";
import { landWorkers } from "./land.ts";
import { processPool } from "./processes.ts";

/** A region's files as they travel: its text and its pictures, each a PNG. */
export const RegionFiles = Schema.Struct({
  text: Schema.String,
  ground: Schema.Uint8Array,
  sites: Schema.Uint8Array,
  height: Schema.Uint8Array,
});
/** A region grown: its files, what the land maker said of it, the squares passed over, and how it kept to its share of a core. */
export const Grew = Schema.Struct({
  region: RegionFiles,
  report: Schema.String,
  passed: Schema.Array(Schema.String),
  /** Milliseconds it worked, and all it took (working and resting). */
  busy: Schema.Number,
  took: Schema.Number,
});

export class Growing extends RpcGroup.make(
  Rpc.make("LandIds", { payload: { text: Schema.String }, success: Schema.Array(Schema.String) }),
  Rpc.make("Measure", {
    payload: { text: Schema.String, bodies: Schema.Array(Schema.Tuple([Schema.String, Schema.String])) },
    success: Schema.NullOr(Estate),
  }),
  Rpc.make("Grow", {
    payload: { seed: Schema.Int, made: Schema.Array(RegionFiles), gates: Schema.Array(Schema.Literals(TOWN_KINDS)) },
    success: Grew,
  }),
) {}

const start = RpcClient.make(Growing);

// One short-lived worker for one region, or for one pass over older saves lacking an estate size.
export const withGrower = <A, E>(use: (worker: Effect.Success<typeof start>) => Effect.Effect<A, E>) =>
  Effect.scoped(Effect.flatMap(start, use)).pipe(
    Effect.provide(processPool(new URL("./grower-served.ts", import.meta.url), 1)),
    landWorkers.run("grow"),
  );

/** The next region of the world whose regions so far are `made` (the first first), grown in a worker started for it. */
export const growInWorker = (seed: number, made: readonly (typeof RegionFiles.Type)[], gates: readonly TownKind[]) =>
  withGrower((worker) => worker.Grow({ seed, made, gates }));

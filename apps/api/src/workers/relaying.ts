// A Works yard laid on a home's land off the thread that serves (`world/relay.ts`, `world/take.ts`, `relayer-served.ts`):
// the land made round what it built and the yard set on it, in a worker of its own, started for each yard and stopped
// after it, one yard at a time, resting as it goes so that it keeps under half a core.
import { Effect, Layer, Schema } from "effect";
import { Rpc, RpcClient, RpcGroup } from "effect/rpc";

import { landWorkers } from "./land.ts";
import { pool } from "./platform.ts";

/** The relayer's pool, made for each land: a worker started for it and stopped after, in the land turn. */
const relayers = () => pool(new URL("./relayer.ts", import.meta.url), "land");

/** A region of the world as it travels: its text and its pictures, each a PNG; `first` for the world's first region. */
export const RegionSent = Schema.Struct({
  text: Schema.String,
  first: Schema.Boolean,
  ground: Schema.Uint8Array,
  sites: Schema.Uint8Array,
  height: Schema.Uint8Array,
});
/** A home site: which of the regions sent it is in, and its place in that region's list. */
export const HomeSent = Schema.Struct({ region: Schema.Int, place: Schema.Int });

export const Laying = Schema.Struct({
  /**
   * `relay`: a yard of before the world laid again round what it built on its home, `homes`' one (none: off the world);
   * `house`: the same for a yard with no home, on the first of `homes` with room for it, else off the world; `take`: the
   * yard moved to `homes`' one, its routes as long as `ways`, back with the box it left it with if it stood there (`stood`);
   * `holes`: the yard on its home, `homes`' one, its land's holes filled (`holesRelay`), or `unchanged` for a whole land.
   */
  kind: Schema.Literals(["relay", "house", "take", "holes"]),
  text: Schema.String,
  bodies: Schema.Array(Schema.Tuple([Schema.String, Schema.String])),
  regions: Schema.Array(RegionSent),
  homes: Schema.Array(HomeSent),
  ways: Schema.Array(Schema.NullOr(Schema.Number)),
  between: Schema.optionalKey(Schema.Array(Schema.Struct({ a: Schema.Null, b: Schema.Int, length: Schema.Int }))),
  stood: Schema.optional(Schema.NullOr(Schema.Struct({ w: Schema.Int, h: Schema.Int }))),
});

export const Laid = Schema.Struct({
  laid: Schema.Union([
    Schema.Struct({
      text: Schema.String,
      record: Schema.Struct({ id: Schema.String, body: Schema.String }),
      returned: Schema.Array(Schema.Struct({ kind: Schema.Int, count: Schema.Int })),
    }),
    Schema.Struct({
      refused: Schema.Literals(["settled", "too_small", "no_room", "not_placed", "unreadable", "unchanged", "held"]),
      why: Schema.String,
    }),
  ]),
  /** Which of `homes` it was laid on; null for none (off the world, or refused). */
  home: Schema.NullOr(Schema.Int),
  /** What a re-lay would have lost, by kind, so it was held and not written (`gateOf`): none for one laid. */
  held: Schema.Array(Schema.String),
  /** Each home that had no room, why. */
  said: Schema.Array(Schema.String),
  /** Milliseconds it worked, and all it took (working and resting). */
  busy: Schema.Number,
  took: Schema.Number,
});

/** An outpost gate's land to make (`outpostLand`): its site as `homes`' one, its town's kind and its seams' richness (`gateSeams`). */
export const OutpostLaying = Schema.Struct({
  regions: Schema.Array(RegionSent),
  homes: Schema.Array(HomeSent),
  kind: Schema.Literals(["metropolis", "hills", "harbour", "wood-edge", "crossing", "open"]),
  rich: Schema.Literals([20, 30, 40]),
});

export const OutpostLaid = Schema.Struct({
  laid: Schema.Union([
    Schema.Struct({ record: Schema.Struct({ id: Schema.String, body: Schema.String }) }),
    Schema.Struct({ refused: Schema.Literals(["no_room", "not_laid"]), why: Schema.String }),
  ]),
  busy: Schema.Number,
  took: Schema.Number,
});

export class Relaying extends RpcGroup.make(
  Rpc.make("Lay", { payload: Laying, success: Laid }),
  Rpc.make("Outpost", { payload: OutpostLaying, success: OutpostLaid }),
) {}

/** A yard laid on a home's land (`Laying`) in a worker started for it. */
export const layInWorker = (laying: typeof Laying.Type) =>
  Effect.scoped(
    Effect.gen(function* () {
      const client = yield* RpcClient.make(Relaying);
      return yield* client.Lay(laying);
    }),
  ).pipe(Effect.provide(relayers()), landWorkers.run(laying.kind));

/** A region as Leaf holds it: its text and its pictures, each a PNG. */
interface RegionHeld {
  readonly text: string;
  readonly ground: Uint8Array;
  readonly sites: Uint8Array;
  readonly height: Uint8Array;
}

/** What a yard's worker is sent of the world for `sited` homes (by region and place in it): each region once, the first marked. */
export function homesSent(
  all: readonly RegionHeld[],
  sited: readonly { readonly region: number; readonly place: number }[],
): Pick<typeof Laying.Type, "regions" | "homes"> {
  const order: number[] = [];
  const homes = sited.map(({ region, place }) => {
    if (!order.includes(region)) order.push(region);
    return { region: order.indexOf(region), place };
  });
  const regions = order.map((n) => {
    const r = all[n];
    if (r === undefined) throw new Error(`no region ${n}`);
    return { text: r.text, first: n === 0, ground: r.ground, sites: r.sites, height: r.height };
  });
  return { regions, homes };
}

const later = {
  laid: { refused: "not_laid", why: "Leaf could not make that land just now. Try again." },
  home: null,
  held: [],
  said: [],
  busy: 0,
  took: 0,
} as const;

/** A full queue is an ordinary refusal. A worker failure also leaves the yard alone, and is logged. */
export const laidInWorker = (laying: typeof Laying.Type) =>
  layInWorker(laying).pipe(
    Effect.catchTag("TimeoutError", () => Effect.succeed(later)),
    Effect.catchCause((cause) => Effect.as(Effect.logError("A yard's land was not made in its worker", cause), later)),
  );

/** Time waiting for the land turn, starting and running the worker, and the part
 * the worker itself spent reading the region and making the land. */
export interface OutpostTime {
  readonly landMs: number;
  readonly landWorkerMs: number;
}

/**
 * An outpost gate's land made in a worker started for it, in the land turn a take waits on (`landWorkers`); or, where
 * the turn did not come or the worker failed, refused for now (`not_laid`): nothing changes, and a failure is logged.
 */
export const outpostLandInWorker = (laying: typeof OutpostLaying.Type, measured?: (time: OutpostTime) => void) =>
  Effect.suspend(() => {
    const start = performance.now();
    return Effect.gen(function* () {
      // Build both in the land turn's scope so closing either cannot delay the purchase.
      const context = yield* Layer.build(relayers());
      const client = yield* RpcClient.make(Relaying).pipe(Effect.provideContext(context));
      return yield* client.Outpost(laying);
    }).pipe(
      landWorkers.run("outpost"),
      Effect.map((made) => {
        measured?.({ landMs: Math.round(performance.now() - start), landWorkerMs: Math.round(made.took) });
        return made.laid;
      }),
      Effect.catchTag("TimeoutError", () => Effect.succeed(later.laid)),
      Effect.catchCause((cause) =>
        Effect.as(Effect.logError("An outpost's land was not made in its worker", cause), later.laid),
      ),
    );
  });

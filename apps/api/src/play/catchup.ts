// The play service writes what a worker gives back itself, over the `rev` it read; it never takes a worker's word for anything else.
import { GAME_IDS } from "@sequoia-leaf/core";
import { Context, Deferred, Effect, Exit, Layer, Metric, Schema, Scope } from "effect";
import { Rpc, RpcClient, RpcGroup } from "effect/rpc";

import { AppConfig } from "../config.ts";
import { seriesOf } from "../metrics.ts";
import { PlayerUuid } from "../wire.ts";
import { processPool } from "../workers/processes.ts";
import { Estate } from "../world/estate.ts";
import { goesBefore, nextCatchup, type Weighed } from "./slices.ts";
import type { SliceAsked, Sliced } from "./tending.ts";

const Standing = Schema.Struct({
  score: Schema.Number,
  also: Schema.Record(Schema.String, Schema.Number),
  counts: Schema.optionalKey(Schema.Array(Schema.String)),
});

const Running = Schema.Struct({ at: Schema.Number, until: Schema.Number });

const Items = Schema.Record(Schema.String, Schema.Unknown);
const Order = Schema.Struct({
  n: Schema.Int,
  want: Items,
  cap: Items,
  limit: Schema.optionalKey(Schema.Int),
  last: Schema.Array(Schema.String),
});
const World = Schema.Struct({
  names: Schema.Array(Schema.String),
  ways: Schema.Array(Schema.NullOr(Schema.Number)),
  between: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        a: Schema.NullOr(Schema.Int),
        b: Schema.NullOr(Schema.Int),
        length: Schema.Int,
      }),
    ),
  ),
  builds: Schema.optionalKey(Schema.Array(Schema.Array(Schema.String))),
  townHelp: Schema.optionalKey(Schema.Int),
  makerNotes: Schema.optionalKey(Schema.Array(Schema.String)),
  orders: Schema.optionalKey(Schema.Array(Schema.NullOr(Order))),
});

export class Catching extends RpcGroup.make(
  Rpc.make("Slice", {
    payload: {
      id: Schema.Number,
      game: Schema.Literals(GAME_IDS),
      player: PlayerUuid,
      guest: Schema.Boolean,
      lands: Schema.optionalKey(Schema.Array(Schema.Struct({ id: Schema.String, body: Schema.String }))),
      world: Schema.optionalKey(Schema.NullOr(World)),
      text: Schema.String,
      postcard: Schema.NullOr(Schema.String),
      due: Schema.Boolean,
      at: Schema.Number,
      awards: Schema.Array(Schema.String),
      room: Schema.Number,
      ms: Schema.Number,
    },
    success: Schema.Union([
      Schema.Struct({ status: Schema.Literals(["unreadable", "rests", "unchanged"]) }),
      Schema.Struct({
        status: Schema.Literal("kept"),
        stood: Schema.NullOr(Standing),
        text: Schema.String,
        changed: Schema.Boolean,
        estate: Schema.optionalKey(Estate),
        standing: Schema.NullOr(Standing),
        won: Schema.Array(Schema.String),
        dueAt: Schema.NullOr(Schema.Number),
        postcard: Schema.NullOr(Schema.String),
        further: Schema.Boolean,
        at: Schema.Number,
        from: Schema.NullOr(Running),
        running: Schema.NullOr(Running),
      }),
    ]),
  }),
) {}

const CATCHUP = new URL("./catchup-served.ts", import.meta.url);

const waiting = Metric.gauge("leaf_play_catchup_waiting", {
  description: "States waiting for a catch-up worker",
});
export const catchupDropped = seriesOf(
  Metric.counter("leaf_play_catchup_dropped_total", {
    description: "Catch-up results not kept because the stored state moved on, by game",
    incremental: true,
  }),
);
export const catchupFailed = seriesOf(
  Metric.counter("leaf_play_catchup_failed_total", {
    description: "Catch-ups a worker failed, by game",
    incremental: true,
  }),
);

export interface Turn {
  readonly slice: (asked: SliceAsked) => Effect.Effect<Sliced, unknown>;
  // In the line before the worker is given back, so a catch-up between two slices never loses its place to one behind it.
  readonly pass: Effect.Effect<void>;
}

export interface Catchups {
  readonly turn: (id: number, weigh: () => Weighed) => Effect.Effect<Turn, never, Scope.Scope>;
  readonly ahead: (id: number) => number;
}

export const CatchupWorkers = Context.Reference<Catchups | null>("leaf/CatchupWorkers", {
  defaultValue: () => null,
});

interface Waiting {
  readonly id: number;
  readonly weigh: () => Weighed;
  readonly go: Deferred.Deferred<void>;
}

interface Held {
  on: boolean;
}

export const catchupsOf = (size: number) =>
  Layer.effect(CatchupWorkers)(
    size === 0
      ? Effect.succeed(null)
      : Effect.gen(function* () {
          const scope = yield* Effect.scope;
          const client = yield* Effect.cached(
            Effect.gen(function* () {
              const context = yield* Layer.build(processPool(CATCHUP, size));
              return yield* RpcClient.make(Catching).pipe(Effect.provideContext(context));
            }).pipe(Scope.provide(scope)),
          );
          const line: Waiting[] = [];
          const running = new Set<number>();
          const turns = { free: size };
          const giveBack = () => {
            const next = nextCatchup(line.map((waiter) => waiter.weigh()));
            if (next === null) {
              turns.free++;
              return;
            }
            const [waiter] = line.splice(next, 1);
            if (waiter) Deferred.doneUnsafe(waiter.go, Exit.void);
          };
          const inLine = (me: Waiting, held: Held) =>
            Metric.update(waiting, line.length).pipe(
              Effect.andThen(Deferred.await(me.go)),
              Effect.onExit(() =>
                Effect.sync(() => {
                  const at = line.indexOf(me);
                  if (at >= 0) line.splice(at, 1);
                  else held.on = true;
                }),
              ),
              Effect.ensuring(Effect.suspend(() => Metric.update(waiting, line.length))),
            );
          const take = (id: number, weigh: () => Weighed, held: Held) =>
            Effect.suspend(() => {
              if (turns.free > 0) {
                turns.free--;
                held.on = true;
                return Effect.void;
              }
              const me: Waiting = { id, weigh, go: Deferred.makeUnsafe<void>() };
              line.push(me);
              return inLine(me, held);
            });
          const release = (held: Held) =>
            Effect.sync(() => {
              if (!held.on) return;
              held.on = false;
              giveBack();
            });
          const ahead = (id: number): number => {
            const me = line.find((waiter) => waiter.id === id);
            if (me === undefined) return 0;
            const mine = me.weigh();
            const before = line.filter((waiter) => waiter !== me && goesBefore(waiter.weigh(), mine)).length;
            return before + running.size - (running.has(id) ? 1 : 0);
          };
          return {
            turn: (id, weigh) =>
              Effect.gen(function* () {
                const held: Held = { on: false };
                yield* Effect.addFinalizer(() => release(held));
                yield* take(id, weigh, held);
                return {
                  slice: (asked) =>
                    Effect.suspend(() => {
                      running.add(id);
                      return Effect.flatMap(client, (rpc) => rpc.Slice(asked));
                    }).pipe(Effect.ensuring(Effect.sync(() => running.delete(id)))),
                  pass: Effect.suspend(() => {
                    const me: Waiting = { id, weigh, go: Deferred.makeUnsafe<void>() };
                    line.push(me);
                    held.on = false;
                    giveBack();
                    return inLine(me, held);
                  }),
                } satisfies Turn;
              }),
            ahead,
          } satisfies Catchups;
        }),
  );

export const Catchup = Layer.unwrap(AppConfig.useSync(({ playWorkers }) => catchupsOf(playWorkers)));

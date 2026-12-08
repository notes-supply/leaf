/**
 * Catching a state up off the thread that serves: a pool of Bun workers (`LEAF_PLAY_WORKERS`, one
 * by default; none runs everything on the serving thread as before), each bringing a stored state a
 * slice of the way on toward a moment as Leaf's own tend brings it (`sliceOf`), and saying what
 * keeping it writes. The play service hands a worker the text it last wrote, and writes what comes
 * back itself, over the `rev` it read (`write.ts`), slice after slice (`catching.ts`); it never
 * takes a worker's word for anything else. A worker keeps a catch-up's state between its slices.
 *
 * The workers run the same files as the thread that serves, so the same rules (`platform.ts`). They
 * are started at the first catch-up, so that a Leaf with none to do starts none. One slice goes to
 * one worker at a time, and a worker given back goes to the slice that comes next (`nextCatchup`):
 * those somebody waits on first, the least work left first; Leaf's own sweep of the others after.
 */
import { GAME_IDS } from "@sequoia-leaf/core";
import { Context, Deferred, Effect, Exit, Layer, Metric, Schema, Scope } from "effect";
import { Rpc, RpcClient, RpcGroup } from "effect/rpc";

import { AppConfig } from "../config.ts";
import { seriesOf } from "../metrics.ts";
import { PlayerUuid } from "../wire.ts";
import { pool } from "../workers/platform.ts";
import { goesBefore, nextCatchup, type Weighed } from "./slices.ts";
import type { SliceAsked, Sliced } from "./tending.ts";

const Standing = Schema.Struct({
  score: Schema.Number,
  also: Schema.Record(Schema.String, Schema.Number),
  counts: Schema.optionalKey(Schema.Array(Schema.String)),
});

/** How far a state has run (`Held.running`): the moment it stands at, and the one it would run to. */
const Running = Schema.Struct({ at: Schema.Number, until: Schema.Number });

/** The catch-up worker's one question: a stored state brought a slice of the way on (`SliceAsked`, `Sliced`). */
export class Catching extends RpcGroup.make(
  Rpc.make("Slice", {
    payload: {
      id: Schema.Number,
      game: Schema.Literals(GAME_IDS),
      player: PlayerUuid,
      guest: Schema.Boolean,
      text: Schema.String,
      postcard: Schema.NullOr(Schema.String),
      due: Schema.Boolean,
      at: Schema.Number,
      awards: Schema.Array(Schema.String),
      room: Schema.Number,
      records: Schema.Record(Schema.String, Schema.String),
      ms: Schema.Number,
    },
    success: Schema.Union([
      Schema.Struct({ status: Schema.Literals(["unreadable", "rests", "unchanged"]) }),
      Schema.Struct({
        status: Schema.Literal("kept"),
        stood: Schema.NullOr(Standing),
        text: Schema.String,
        changed: Schema.Boolean,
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

/** The catch-up worker's module. */
const ENTRY = new URL("./catchup-worker.ts", import.meta.url);

const waiting = Metric.gauge("leaf_play_catchup_waiting", {
  description: "States waiting for a catch-up worker",
});
/** A worker's result not kept, by game: what was stored moved on meanwhile (another Leaf wrote it), and the job was done again. */
export const catchupDropped = seriesOf(
  Metric.counter("leaf_play_catchup_dropped_total", {
    description: "Catch-up results not kept because the stored state moved on, by game",
    incremental: true,
  }),
);
/** A worker that failed a catch-up, by game: the job was done on the serving thread instead. */
export const catchupFailed = seriesOf(
  Metric.counter("leaf_play_catchup_failed_total", {
    description: "Catch-ups a worker failed, done on the serving thread instead, by game",
    incremental: true,
  }),
);

/** A worker held for a catch-up (`Catchups.turn`): its slices run on it, and between them the turn is passed on. */
export interface Turn {
  /** Brings a stored state a slice of the way on (`sliceOf`) on the worker held. Fails when the worker does. */
  readonly slice: (asked: SliceAsked) => Effect.Effect<Sliced, unknown>;
  /**
   * Puts the catch-up's next slice in the line and gives the worker back (`nextCatchup`): to that
   * slice again when it comes first, else once its turn comes. In the line before the worker is given
   * back, so a catch-up between two slices never loses its place to one behind it.
   */
  readonly pass: Effect.Effect<void>;
}

/** Catching states up on the workers, as the play service asks for it. */
export interface Catchups {
  /**
   * A worker for catch-up `id`, once one is free for it, weighed as it waits by `weigh`
   * (`nextCatchup`); given back as the scope closes.
   */
  readonly turn: (id: number, weigh: () => Weighed) => Effect.Effect<Turn, never, Scope.Scope>;
  /** How many catch-ups go before catch-up `id`'s next slice: on a worker now, or ahead of it in the line. */
  readonly ahead: (id: number) => number;
}

/** The catch-up workers, or none: everything is caught up on the serving thread. None unless given. */
export const CatchupWorkers = Context.Reference<Catchups | null>("leaf/CatchupWorkers", {
  defaultValue: () => null,
});

/** One catch-up waiting for a worker: which, how it is weighed as it waits, and its go. */
interface Waiting {
  readonly id: number;
  readonly weigh: () => Weighed;
  readonly go: Deferred.Deferred<void>;
}

/** Whether a turn holds its worker: a turn passed on holds none until its go comes. */
interface Held {
  on: boolean;
}

/** `size` catch-up workers, none for 0. */
export const catchupsOf = (size: number) =>
  Layer.effect(CatchupWorkers)(
    size === 0
      ? Effect.succeed(null)
      : Effect.gen(function* () {
          const scope = yield* Effect.scope;
          // The pool, made as the first catch-up asks for it, and kept for as long as the layer lasts.
          const client = yield* Effect.cached(
            Effect.gen(function* () {
              const context = yield* Layer.build(pool(ENTRY, size));
              return yield* RpcClient.make(Catching).pipe(Effect.provideContext(context));
            }).pipe(Scope.provide(scope)),
          );
          const line: Waiting[] = [];
          // The catch-ups whose slices the workers are running, and how many workers are free.
          const running = new Set<number>();
          const turns = { free: size };
          /** A worker given back: to the next in line (`nextCatchup`), or free. */
          const giveBack = () => {
            const next = nextCatchup(line.map((waiter) => waiter.weigh()));
            if (next === null) {
              turns.free++;
              return;
            }
            const [waiter] = line.splice(next, 1);
            if (waiter) Deferred.doneUnsafe(waiter.go, Exit.void);
          };
          /** Waits in the line for its go; let go of as it waits it leaves the line, or, given the worker just then, holds it. */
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
          /** A worker taken, at once or in its turn. */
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
          /** The worker given back, once, by a turn that holds it. */
          const release = (held: Held) =>
            Effect.sync(() => {
              if (!held.on) return;
              held.on = false;
              giveBack();
            });
          /** How many go before `id`'s next slice: those on a worker but its own, and those ahead of it in the line. */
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

/** The catch-up workers the settings ask for (`LEAF_PLAY_WORKERS`). */
export const Catchup = Layer.unwrap(AppConfig.useSync(({ playWorkers }) => catchupsOf(playWorkers)));

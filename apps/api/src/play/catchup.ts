/**
 * Catching a state up off the thread that serves: a pool of Bun workers (`LEAF_PLAY_WORKERS`, one
 * by default; none runs everything on the serving thread as before), each bringing a stored state on
 * to a moment as Leaf's own tend brings it (`tendOf`) and saying what keeping it writes. The play
 * service hands a worker the text it read, and writes what comes back itself, over the `rev` it
 * read (`write.ts`); it never takes a worker's word for anything else.
 *
 * The workers run the same files as the thread that serves, so the same rules (`platform.ts`). They
 * are started at the first catch-up, so that a Leaf with none to do starts none. One state goes to
 * one worker at a time; the states waiting for one take their turns as the play service's slices
 * do (`nextSlice`): its players' first, in the order they asked, and Leaf's own tends one turn after
 * each `TEND_WAITS` of theirs.
 */
import { GAME_IDS } from "@sequoia-leaf/core";
import { Context, Deferred, Effect, Exit, Layer, Metric, Schema, Scope } from "effect";
import { Rpc, RpcClient, RpcGroup } from "effect/rpc";

import { AppConfig } from "../config.ts";
import { seriesOf } from "../metrics.ts";
import { PlayerUuid } from "../wire.ts";
import { pool } from "../workers/platform.ts";
import { type Asked, nextSlice, TEND_WAITS } from "./slices.ts";
import type { TendAsked, Tended } from "./tending.ts";

const Standing = Schema.Struct({
  score: Schema.Number,
  also: Schema.Record(Schema.String, Schema.Number),
  counts: Schema.optionalKey(Schema.Array(Schema.String)),
});

/** The catch-up worker's one question: a stored state brought on to a moment (`TendAsked`, `Tended`). */
export class Catching extends RpcGroup.make(
  Rpc.make("Tend", {
    payload: {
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

/** Catching states up on the workers, as the play service asks for it. */
export interface Catchups {
  /**
   * Brings a stored state on (`tendOf`) on a worker, once one is free for it: weighed by `whose` it
   * is as it waits (a player's job, or Leaf's own tend with none behind it; and when it came), the
   * players' first. `started` is told as a worker takes it. Fails when the worker does.
   */
  readonly tend: (asked: TendAsked, whose: () => Asked, started: () => void) => Effect.Effect<Tended, unknown>;
}

/** The catch-up workers, or none: everything is caught up on the serving thread. None unless given. */
export const CatchupWorkers = Context.Reference<Catchups | null>("leaf/CatchupWorkers", {
  defaultValue: () => null,
});

/** One state waiting for a worker: whose it is, as it waits, and its go. */
interface Waiting {
  readonly whose: () => Asked;
  readonly go: Deferred.Deferred<void>;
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
          const turns = { free: size, waited: 0 };
          /** A worker given back: to the next in line (`nextSlice`), or free. */
          const giveBack = () => {
            const turn = nextSlice(
              line.map((waiter) => waiter.whose()),
              turns.waited,
              TEND_WAITS,
            );
            if (turn === null) {
              turns.free++;
              return;
            }
            turns.waited = turn.waited;
            const [next] = line.splice(turn.index, 1);
            if (next) Deferred.doneUnsafe(next.go, Exit.void);
          };
          /** A worker taken, at once or in its turn; one let go of as it waits leaves the line, or gives on the worker it was just given. */
          const take = (whose: () => Asked) =>
            Effect.suspend(() => {
              if (turns.free > 0) {
                turns.free--;
                return Effect.void;
              }
              const me: Waiting = { whose, go: Deferred.makeUnsafe<void>() };
              line.push(me);
              return Metric.update(waiting, line.length).pipe(
                Effect.andThen(Deferred.await(me.go)),
                Effect.onInterrupt(() =>
                  Effect.sync(() => {
                    const at = line.indexOf(me);
                    if (at >= 0) line.splice(at, 1);
                    else giveBack();
                  }),
                ),
                Effect.ensuring(Effect.suspend(() => Metric.update(waiting, line.length))),
              );
            });
          return {
            tend: (asked, whose, started) =>
              Effect.uninterruptibleMask((restore) =>
                restore(take(whose)).pipe(
                  Effect.andThen(
                    restore(
                      Effect.gen(function* () {
                        started();
                        return yield* (yield* client).Tend(asked);
                      }),
                    ).pipe(Effect.ensuring(Effect.sync(giveBack))),
                  ),
                ),
              ),
          } satisfies Catchups;
        }),
  );

/** The catch-up workers the settings ask for (`LEAF_PLAY_WORKERS`). */
export const Catchup = Layer.unwrap(AppConfig.useSync(({ playWorkers }) => catchupsOf(playWorkers)));

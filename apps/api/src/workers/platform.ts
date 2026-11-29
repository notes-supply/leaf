/**
 * Leaf's threads beside the one that serves: Bun workers, each running an RPC server of its own
 * (`served`), asked through a pool of them (`pool`). The platform is Effect's for Bun
 * (`@effect/platform-bun`'s `BunWorker`) but for one thing: a worker that stops (it exited, or was
 * ended) fails what was asked of it, and the pool puts another in its place. Bun's own platform
 * hears a worker's errors only, so one that exits leaves what it was asked waiting for good.
 *
 * A worker runs the module at its address in a thread of its own, from the same files the serving
 * thread runs: the image's, which nothing changes while Leaf runs; in development a change to them
 * starts Leaf again (`bun --watch`), workers and all.
 */
import { BunWorkerRunner } from "@effect/platform-bun";
import { Deferred, Effect, Exit, Layer, Option, Scope, Stream } from "effect";
import { RpcClient, RpcServer } from "effect/rpc";
import { Worker } from "effect/workers";
import { WorkerError, WorkerUnknownError } from "effect/workers/WorkerError";

/** How long a worker told to stop has before it is ended: well inside Leaf's own two seconds to stop (`main.ts`). */
const STOPPING_MS = 1000;

/** The first of an event target's events of a kind, waited for in a scope that lets go of the listener. */
const first = <A = unknown>(target: globalThis.Worker, type: string) =>
  Stream.runHead(Stream.fromEventListener<A>(target, type));

/** Bun's workers as Effect's workers run them, each one failing what it was asked once it stops. */
const platform = Worker.makePlatform<globalThis.Worker>()({
  setup: ({ scope, worker }) =>
    Effect.gen(function* () {
      const closed = Deferred.makeUnsafe<void>();
      // A worker's first word is that it is ready (Effect's `[0]`): until then it hears nothing.
      const ready = Deferred.makeUnsafe<void>();
      yield* Effect.forkIn(Effect.andThen(first(worker, "close"), Deferred.done(closed, Exit.void)), scope);
      yield* Effect.forkIn(Effect.andThen(first(worker, "message"), Deferred.done(ready, Exit.void)), scope);
      // Told to stop (Effect's own message for it), and ended if it has not stopped in time; one not
      // ready yet would not hear it, and has done nothing to finish: it is ended at once.
      yield* Scope.addFinalizer(
        scope,
        Effect.suspend(() => {
          if (!Deferred.isDoneUnsafe(ready)) return Effect.sync(() => worker.terminate());
          // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker's postMessage takes no origin
          worker.postMessage([1]);
          return Deferred.await(closed);
        }).pipe(
          Effect.interruptible,
          Effect.timeout(STOPPING_MS),
          Effect.catchCause(() => Effect.sync(() => worker.terminate())),
        ),
      );
      return worker;
    }),
  listen: ({ deferred, emit, port, scope }) => {
    const fail = (message: string, cause: unknown) =>
      Deferred.fail(deferred, new WorkerError({ reason: new WorkerUnknownError({ message, cause }) }));
    const messages = Stream.fromEventListener<MessageEvent>(port, "message");
    const errors = Effect.flatMap(first<ErrorEvent>(port, "error"), (event) =>
      fail("The worker failed", Option.getOrUndefined(Option.map(event, (error) => error.error ?? error.message))),
    );
    return Effect.all(
      [
        Stream.runForEach(messages, (event) => Effect.sync(() => emit(event.data))),
        errors,
        Effect.andThen(first(port, "close"), fail("The worker stopped", null)),
      ].map((listening) => Effect.forkIn(listening, scope)),
      { discard: true },
    );
  },
});

/**
 * A pool of `size` workers running the module at `entry`, each doing one thing at a time, for an
 * RPC client to ask (`RpcClient.make`); each is started as the pool is made.
 */
export const pool = (entry: URL, size: number) =>
  RpcClient.layerProtocolWorker({ size, concurrency: 1 }).pipe(
    Layer.provide(
      Layer.merge(
        Layer.succeed(Worker.WorkerPlatform)(platform),
        Worker.layerSpawner(() => new globalThis.Worker(entry)),
      ),
    ),
  );

/**
 * What a worker's RPC server is served over: the messages of the thread that started it. The
 * worker's handlers may ask it for what that thread told the worker as it started it
 * (`RpcWorker.initialMessage`), given the same layer.
 */
export const overWorker = RpcServer.layerProtocolWorkerRunner.pipe(Layer.provide(BunWorkerRunner.layer));

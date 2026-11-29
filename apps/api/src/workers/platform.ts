/**
 * Leaf's threads beside the one that serves: Bun workers, each running an RPC server of its own
 * (`served`), asked through a pool of them (`pool`). The platform is Effect's for Bun
 * (`@effect/platform-bun`'s `BunWorker`) but for one thing: a worker that stops (it exited, or was
 * ended) fails what was asked of it, and the pool puts another in its place. Bun's own platform
 * hears a worker's errors only, so one that exits leaves what it was asked waiting for good.
 *
 * This is the one module of Leaf's server that listens to a worker's own events (the lint's
 * `raw-browser` is off for it, as for the pages' `scope.ts`): each listener is on the worker in the
 * turn it is made in, and taken off as its scope closes.
 *
 * A worker runs the module at its address in a thread of its own, from the same files the serving
 * thread runs: the image's, which nothing changes while Leaf runs; in development a change to them
 * starts Leaf again (`bun --watch`), workers and all.
 */
import { BunWorkerRunner } from "@effect/platform-bun";
import { Deferred, Effect, Exit, Layer, Scope } from "effect";
import { RpcClient, RpcServer } from "effect/rpc";
import { Worker } from "effect/workers";
import { WorkerError, WorkerUnknownError } from "effect/workers/WorkerError";

/** How long a worker told to stop has before it is ended: well inside Leaf's own two seconds to stop (`main.ts`). */
const STOPPING_MS = 1000;

/** Bun's workers as Effect's workers run them, each one failing what it was asked once it stops. */
const platform = Worker.makePlatform<globalThis.Worker>()({
  // Every listener is on the worker before this thread's turn ends, as in Effect's own platform:
  // a worker's first word (that it is ready) and its stopping are heard however soon they come.
  setup: ({ scope, worker }) => {
    const closed = Deferred.makeUnsafe<void>();
    // A worker's first word is that it is ready (Effect's `[0]`): until then it hears nothing.
    const heard = { ready: false };
    worker.addEventListener("close", () => void Deferred.doneUnsafe(closed, Exit.void), { once: true });
    worker.addEventListener("message", () => void (heard.ready = true), { once: true });
    // Told to stop (Effect's own message for it), and ended if it has not stopped in time; one not
    // ready yet would not hear it, and has done nothing to finish: it is ended at once.
    const stop = Effect.suspend(() => {
      if (!heard.ready) return Effect.sync(() => worker.terminate());
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker's postMessage takes no origin
      worker.postMessage([1]);
      return Deferred.await(closed);
    }).pipe(
      Effect.interruptible,
      Effect.timeout(STOPPING_MS),
      Effect.catchCause(() => Effect.sync(() => worker.terminate())),
    );
    return Effect.as(Scope.addFinalizer(scope, stop), worker);
  },
  listen: ({ deferred, emit, port, scope }) => {
    const fail = (message: string, cause: unknown) =>
      void Deferred.doneUnsafe(deferred, new WorkerError({ reason: new WorkerUnknownError({ message, cause }) }));
    const onMessage = (event: MessageEvent) => emit(event.data);
    const onError = (event: ErrorEvent) => fail("The worker failed", event.error ?? event.message);
    const onClose = () => fail("The worker stopped", null);
    port.addEventListener("message", onMessage);
    port.addEventListener("error", onError);
    port.addEventListener("close", onClose);
    return Scope.addFinalizer(
      scope,
      Effect.sync(() => {
        port.removeEventListener("message", onMessage);
        port.removeEventListener("error", onError);
        port.removeEventListener("close", onClose);
      }),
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

/**
 * Leaf's threads beside the one that serves: Bun workers, each running an RPC server of its own
 * (`served`), asked through a pool of them (`pool`). The platform is Effect's for Bun
 * (`@effect/platform-bun`'s `BunWorker`) but for two things: a worker that stops (it exited, or was
 * ended) fails what was asked of it, and the pool puts another in its place; and so does one that
 * says nothing in its first five seconds (`READY_WITHIN_MS`). Bun's own platform hears a worker's
 * errors only, so one that exits, or never starts, leaves what it was asked waiting for good.
 *
 * This is the one module of Leaf's server that listens to a worker's own events (the lint's
 * `raw-browser` is off for it, as for the pages' `scope.ts`): its listeners are on a worker from the
 * turn it is made in to its end, and what they hear is kept for whoever follows the worker later
 * (`hear`, `follow`), so its first word (that it is ready) and its stopping are never missed.
 *
 * A worker runs the module at its address in a thread of its own, its own modules loaded in its
 * first turn (`afterStart`, `start.ts`: Bun's start-up collection of a heap of them could hang the
 * worker), from the same files the serving thread runs: the image's, which nothing changes while Leaf runs; in development a change to them
 * starts Leaf again (`bun --watch`), workers and all.
 */
import { BunWorkerRunner } from "@effect/platform-bun";
import { Deferred, Effect, Exit, Layer, Scope } from "effect";
import { RpcClient, RpcServer } from "effect/rpc";
import { Worker } from "effect/workers";
import { WorkerError, WorkerUnknownError } from "effect/workers/WorkerError";

/** How long a worker told to stop has before it is ended: well inside Leaf's own two seconds to stop (`main.ts`). */
const STOPPING_MS = 1000;

/**
 * How long a worker has to say its first word (that it is ready) before it is given up as one that
 * stopped: what it was asked fails, and the pool makes another. Bun (1.4.5) now and then started a
 * worker that never ran again once its module had run: it heard no message, and ending it was never
 * heard (about one start in a hundred at a load of 40). Its cause, the collection Bun runs as a worker
 * starts, is met by `start.ts`; this bound stays for anything else that keeps a worker silent. A
 * worker that does start says its first word in a quarter of a second, and within two at a load of 60.
 */
export const READY_WITHIN_MS = 5000;

/**
 * What a worker has said and how it stopped, heard from the turn it was made in: whoever follows it
 * later is told all of it, so nothing it says or does before then is missed.
 */
interface Heard {
  readonly said: unknown[];
  /** A worker's first word is that it is ready (Effect's `[0]`): until then it hears nothing. */
  ready: boolean;
  stopped: { readonly message: string; readonly cause: unknown } | null;
  readonly closed: Deferred.Deferred<void>;
  tell: ((data: unknown) => void) | null;
  fail: ((message: string, cause: unknown) => void) | null;
}
const hearing = new WeakMap<globalThis.Worker, Heard>();

/**
 * Listens to a worker for as long as it lasts; called as it is made, and again by whoever asks what
 * it has heard. One that says nothing within `readyWithin` of being made is given up, and ended as far
 * as Bun can.
 */
export function hear(worker: globalThis.Worker, readyWithin = READY_WITHIN_MS): Heard {
  const known = hearing.get(worker);
  if (known) return known;
  const heard: Heard = {
    said: [],
    ready: false,
    stopped: null,
    closed: Deferred.makeUnsafe<void>(),
    tell: null,
    fail: null,
  };
  hearing.set(worker, heard);
  // A worker stops once: its first word of it (an error, its close, or being given up) is the one told.
  const stop = (message: string, cause: unknown): void => {
    if (heard.stopped !== null) return;
    heard.stopped = { message, cause };
    heard.fail?.(message, cause);
  };
  const silent = setTimeout(() => {
    if (heard.ready) return;
    stop(`The worker stopped: it said nothing in its first ${readyWithin} ms`, null);
    worker.terminate();
  }, readyWithin);
  // It keeps nothing running: a Leaf, or a test, done with its workers is not held for it.
  silent.unref();
  worker.addEventListener("message", (event: MessageEvent) => {
    clearTimeout(silent);
    heard.ready = true;
    if (heard.tell) heard.tell(event.data);
    else heard.said.push(event.data);
  });
  worker.addEventListener("error", (event: ErrorEvent) => stop("The worker failed", event.error ?? event.message));
  worker.addEventListener("close", () => {
    clearTimeout(silent);
    Deferred.doneUnsafe(heard.closed, Exit.void);
    stop("The worker stopped", null);
  });
  return heard;
}

/**
 * Follows a worker: told at once what it said before now, in order, and that it stopped if it has;
 * then each thing as it comes. Gives back how to stop following.
 */
export function follow(
  worker: globalThis.Worker,
  tell: (data: unknown) => void,
  fail: (message: string, cause: unknown) => void,
): () => void {
  const heard = hear(worker);
  heard.tell = tell;
  heard.fail = fail;
  for (const data of heard.said.splice(0)) tell(data);
  if (heard.stopped) fail(heard.stopped.message, heard.stopped.cause);
  return () => {
    heard.tell = null;
    heard.fail = null;
  };
}

/** Bun's workers as Effect's workers run them, each one failing what it was asked once it stops. */
const platform = Worker.makePlatform<globalThis.Worker>()({
  setup: ({ scope, worker }) => {
    const heard = hear(worker);
    // Told to stop (Effect's own message for it), and ended if it has not stopped in time; one not
    // ready yet would not hear it, and has done nothing to finish: it is ended at once.
    const stop = Effect.suspend(() => {
      if (!heard.ready) return Effect.sync(() => worker.terminate());
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker's postMessage takes no origin
      worker.postMessage([1]);
      return Deferred.await(heard.closed);
    }).pipe(
      Effect.interruptible,
      Effect.timeout(STOPPING_MS),
      Effect.catchCause(() => Effect.sync(() => worker.terminate())),
    );
    return Effect.as(Scope.addFinalizer(scope, stop), worker);
  },
  listen: ({ deferred, emit, port, scope }) =>
    Scope.addFinalizer(
      scope,
      Effect.sync(
        follow(port, emit, (message, cause) => {
          Deferred.doneUnsafe(deferred, new WorkerError({ reason: new WorkerUnknownError({ message, cause }) }));
        }),
      ),
    ),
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
        // Heard from the turn it is made in (`hear`).
        Worker.layerSpawner(() => {
          const worker = new globalThis.Worker(entry);
          hear(worker);
          return worker;
        }),
      ),
    ),
  );

/**
 * What a worker's RPC server is served over: the messages of the thread that started it. The
 * worker's handlers may ask it for what that thread told the worker as it started it
 * (`RpcWorker.initialMessage`), given the same layer.
 */
export const overWorker = RpcServer.layerProtocolWorkerRunner.pipe(Layer.provide(BunWorkerRunner.layer));

// The one module of Leaf's server that listens to a worker's own events (the lint's `raw-browser` is off for it): its first word and its stopping are never missed.
// Bun's own platform hears a worker's errors only, so one that exits, or never starts, leaves what it was asked waiting for good.
import { BunWorkerRunner } from "@effect/platform-bun";
import { Deferred, Effect, Exit, Layer, Scope } from "effect";
import { RpcClient, RpcServer } from "effect/rpc";
import { Worker } from "effect/workers";
import { WorkerError, WorkerUnknownError } from "effect/workers/WorkerError";

const STOPPING_MS = 1000;

// Bun (1.4.5) now and then started a worker that never ran again once its module had run (about one start in a hundred at a load of 40).
export const READY_WITHIN_MS = 5000;

interface Heard {
  readonly said: unknown[];
  ready: boolean;
  waitForClose?: boolean;
  stopped: { readonly message: string; readonly cause: unknown } | null;
  readonly closed: Deferred.Deferred<void>;
  tell: ((data: unknown) => void) | null;
  fail: ((message: string, cause: unknown) => void) | null;
}
const hearing = new WeakMap<globalThis.Worker, Heard>();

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

const platform = Worker.makePlatform<globalThis.Worker>()({
  setup: ({ scope, worker }) => {
    const heard = hear(worker);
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
    // terminate() only asks Bun to stop. Keep the land turn until even a failed worker has closed.
    const stopped = heard.waitForClose ? Effect.andThen(stop, Deferred.await(heard.closed)) : stop;
    return Effect.as(Scope.addFinalizer(scope, stopped), worker);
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

export const pool = (entry: URL, size: number | "land") =>
  RpcClient.layerProtocolWorker({ size: size === "land" ? 1 : size, concurrency: 1 }).pipe(
    Layer.provide(
      Layer.merge(
        Layer.succeed(Worker.WorkerPlatform)(platform),
        Worker.layerSpawner(() => {
          const worker = new globalThis.Worker(entry);
          hear(worker).waitForClose = size === "land";
          return worker;
        }),
      ),
    ),
  );

export const overWorker = RpcServer.layerProtocolWorkerRunner.pipe(Layer.provide(BunWorkerRunner.layer));

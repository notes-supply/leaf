// A catch-up pool can be idle for minutes between turns. On Bun 1.4.5 a
// sleeping worker can retain all the process's marking helpers. Keep the
// existing Effect worker protocol, but give each slot a separate Bun process.
import { fileURLToPath } from "node:url";

import { Deferred, Effect, Exit, Layer, Scope } from "effect";
import { RpcClient, RpcServer } from "effect/rpc";
import { Worker, WorkerRunner } from "effect/workers";
import { WorkerError, WorkerUnknownError } from "effect/workers/WorkerError";

import { READY_WITHIN_MS } from "./platform.ts";

class Channel {
  readonly entry: URL;
  child?: Bun.Subprocess;

  constructor(entry: URL) {
    this.entry = entry;
  }

  postMessage(message: unknown) {
    if (!this.child) throw new Error("Missing catch-up process");
    this.child.send(message);
  }
}

const children = Worker.makePlatform<URL>()({
  setup: ({ worker }) => Effect.succeed(new Channel(worker)),
  listen: ({ port, scope, emit, deferred }) =>
    Effect.gen(function* () {
      const ready = yield* Deferred.make<void>();
      const closed = Exit.fail(
        new WorkerError({ reason: new WorkerUnknownError({ message: "The catch-up process stopped", cause: null }) }),
      );
      const fail = () => {
        Deferred.doneUnsafe(deferred, closed);
      };
      const child = Bun.spawn([process.execPath, fileURLToPath(port.entry)], {
        stdin: "ignore",
        stdout: "ignore",
        stderr: "inherit",
        ipc(message) {
          Deferred.doneUnsafe(ready, Exit.void);
          emit(message);
        },
        onDisconnect: fail,
        onExit: fail,
      });
      port.child = child;
      // The child has no store or commits of its own. Reap it before
      // replacing its slot, including on an interrupted or failed start.
      yield* Scope.addFinalizer(
        scope,
        Effect.promise(async () => {
          if (child.exitCode === null) child.kill("SIGKILL");
          await child.exited;
        }),
      );
      yield* Deferred.await(ready).pipe(
        Effect.timeout(READY_WITHIN_MS),
        Effect.catchTag("TimeoutError", () => Effect.sync(fail)),
        Effect.forkIn(scope),
      );
    }),
});

export const processPool = (entry: URL, size: number) =>
  RpcClient.layerProtocolWorker({ size, concurrency: 1 }).pipe(
    Layer.provide(
      Layer.merge(
        Layer.succeed(Worker.WorkerPlatform)(children),
        Worker.layerSpawner(() => entry),
      ),
    ),
  );

// Same ready, request and reply envelopes as BunWorkerRunner. A disconnected
// parent cannot commit any more replies, so the child must not outlive it.
const start = <O, I>() => {
  const sendUnsafe = (_: number, reply: O) => {
    process.send?.([1, reply]);
  };
  const server: WorkerRunner.WorkerRunner<O, I> = {
    sendUnsafe,
    send: (port, reply) => Effect.sync(() => sendUnsafe(port, reply)),
    run: <A, E, R>(handler: (port: number, message: I) => Effect.Effect<A, E, R> | void) =>
      Effect.gen(function* () {
        const fork = Effect.runForkWith(yield* Effect.context<R>());
        process.on("disconnect", () => process.exit(0));
        if (!process.connected) process.exit(1);
        process.on("message", (packet: WorkerRunner.PlatformMessage<I>) => {
          if (packet[0] === 1) process.exit(0);
          const action = handler(0, packet[1]);
          if (action) fork(action);
        });
        process.send?.([0]);
        return yield* Effect.never;
      }),
  };
  return Effect.succeed(server);
};

export const overIpc = RpcServer.layerProtocolWorkerRunner.pipe(
  Layer.provide(Layer.succeed(WorkerRunner.WorkerRunnerPlatform)({ start })),
);

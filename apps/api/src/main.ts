import { BunFileSystem, BunRuntime, BunSocket } from "@effect/platform-bun";
import { Cause, Effect, Exit, Layer, Logger, Metric, References, Runtime } from "effect";

import { serveLeaf, Services } from "./app.ts";
import { AppConfig } from "./config.ts";
import { BotPresence } from "./discord/presence.ts";
import { EveryMinute, Startup } from "./jobs.ts";
import { MemoryLive } from "./memory.ts";
import { MetricsListener, RuntimeMetrics } from "./metrics.ts";
import { Stop } from "./stop.ts";
import { watchServing } from "./workers/platform.ts";

const Server = Layer.unwrap(
  Effect.gen(function* () {
    const { port } = yield* AppConfig;
    return serveLeaf({ port });
  }),
);

Layer.mergeAll(
  Startup,
  Layer.effectDiscard(
    Effect.acquireRelease(
      Effect.sync(() => watchServing()),
      (worker) => Effect.sync(() => worker.terminate()),
    ),
  ),
  MetricsListener,
  RuntimeMetrics,
  BotPresence.pipe(Layer.provide(BunSocket.layerWebSocketConstructor)),
  Stop.begins("server").pipe(
    Layer.provideMerge(Server),
    Layer.provideMerge(Stop.begins("scheduled_work")),
    Layer.provideMerge(EveryMinute),
  ),
).pipe(
  Layer.provide(Stop.begins("services").pipe(Layer.provideMerge(Services))),
  Layer.provide(MemoryLive.pipe(Layer.provide(BunFileSystem.layer))),
  Layer.provide(Stop.layer({ deadline: "2 seconds", overdue: Effect.sync(() => process.exit(1)) })),
  Layer.provide(Logger.layer([Logger.consoleJson])),
  Layer.provide(Layer.succeed(Metric.MetricRegistry)(new Map())),
  Layer.provide(Layer.succeed(References.TracerEnabled)(false)),
  Layer.launch,
  BunRuntime.runMain({
    teardown: (exit, onExit) =>
      Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause) ? onExit(0) : Runtime.defaultTeardown(exit, onExit),
  }),
);

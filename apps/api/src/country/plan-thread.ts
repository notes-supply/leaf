/**
 * The plan's thread (`plan.ts` starts it): the plan's work (`plan-work.ts`) served to the thread
 * that started it, one question at a time. It reads and writes nothing but the folder parts are kept in.
 */
import { BunRuntime } from "@effect/platform-bun";
import { Effect, Layer } from "effect";
import { RpcServer, RpcWorker } from "effect/rpc";

import { overWorker } from "../workers/platform.ts";
import { PlanWork } from "./plan-work.ts";
import { Planning, PlanStart } from "./planning.ts";

const handlers = Layer.unwrap(
  Effect.map(RpcWorker.initialMessage(PlanStart), (start) => {
    const work = new PlanWork(start);
    return Planning.toLayer({
      Make: ({ key }) => Effect.sync(() => work.make(key)),
      Order: ({ keys }) => Effect.sync(() => work.order(keys)),
    });
  }),
).pipe(Layer.orDie);

BunRuntime.runMain(Layer.launch(RpcServer.layer(Planning).pipe(Layer.provide(handlers), Layer.provide(overWorker))));

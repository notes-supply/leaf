import { BunRuntime } from "@effect/platform-bun";
import { Effect, Layer, Schema } from "effect";
import { Rpc, RpcGroup, RpcServer } from "effect/rpc";

import { overWorker } from "../../src/workers/platform.ts";

export class Probe extends RpcGroup.make(
  Rpc.make("Echo", { payload: { text: Schema.String }, success: Schema.String }),
  Rpc.make("Exit", {}),
) {}

if (!Bun.isMainThread) {
  const handlers = Probe.toLayer({
    Echo: ({ text }) => Effect.succeed(text),
    Exit: () => Effect.sync(() => process.exit(3)),
  });
  BunRuntime.runMain(Layer.launch(RpcServer.layer(Probe).pipe(Layer.provide(handlers), Layer.provide(overWorker))));
}

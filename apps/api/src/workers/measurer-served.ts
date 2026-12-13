// The measurer's worker (`measuring.ts`): measures a Works design as Leaf's rules do (`measureText`), resting as it
// goes so that it keeps under half a core however long the design takes.
import { BunRuntime } from "@effect/platform-bun";
import { measureText } from "@sequoia-leaf/factory";
import { Effect, Layer } from "effect";
import { RpcServer } from "effect/rpc";

import { Measuring } from "./measuring.ts";
import { overWorker } from "./platform.ts";

/** Milliseconds of work before a rest, and how much longer than the work before it each rest is. */
const WORK = 20;
const REST = 1.25;
const resting = new Int32Array(new SharedArrayBuffer(4));

const handlers = Measuring.toLayer(
  Measuring.of({
    Measure: ({ work }) =>
      Effect.sync(() => {
        const started = performance.now();
        const worked = { since: started, busy: 0 };
        // After each `WORK` ms or more, a rest a quarter longer: the worker works no more than 4 ms in every 9.
        const pace = (): void => {
          const now = performance.now();
          if (now - worked.since < WORK) return;
          worked.busy += now - worked.since;
          Atomics.wait(resting, 0, 0, (now - worked.since) * REST);
          worked.since = performance.now();
        };
        const result = measureText(work, pace);
        worked.busy += performance.now() - worked.since;
        return { result, busy: worked.busy, took: performance.now() - started };
      }),
  }),
);

BunRuntime.runMain(Layer.launch(RpcServer.layer(Measuring).pipe(Layer.provide(handlers), Layer.provide(overWorker))));

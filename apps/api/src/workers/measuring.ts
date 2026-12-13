// A Works design measured off the thread that serves (`play/measurer.ts`): in a worker of its own, started for each
// design and stopped after it, one design at a time across all players, so a member saving in a loop piles up no work.
import { Effect, Schema, Semaphore } from "effect";
import { Rpc, RpcClient, RpcGroup } from "effect/rpc";

import { pool } from "./platform.ts";

/** A design measured: what the rules made of it, as text (`measureText`), and how long it worked and took in all, in milliseconds. */
export const Measured = Schema.Struct({
  result: Schema.String,
  busy: Schema.Number,
  took: Schema.Number,
});

export class Measuring extends RpcGroup.make(
  Rpc.make("Measure", { payload: { work: Schema.String }, success: Measured }),
) {}

/** One measuring at a time across all players: a turn of its own, beside the land work's (`land.ts`). */
const turn = Semaphore.makeUnsafe(1);

/** A design, kept as text (`Game.asks`), measured in a worker started for it. */
export const measureInWorker = (work: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      const client = yield* RpcClient.make(Measuring);
      return yield* client.Measure({ work });
    }),
  ).pipe(Effect.provide(pool(new URL("./measurer.ts", import.meta.url), "land")), turn.withPermits(1));

/**
 * What the serving thread asks the plan's thread (`plan-thread.ts`), and what it hears back: a part
 * kept (`Make`), and the order the parts still missing are best kept in (`Order`). The thread is told
 * as it starts where parts are kept and the seed (`PlanStart`).
 */
import { Schema } from "effect";
import { Rpc, RpcGroup } from "effect/rpc";

/** What the plan's thread is told as it starts: where parts are kept, and the seed. */
export const PlanStart = Schema.Struct({ dir: Schema.String, seed: Schema.Int });

/** Keeping a part: whether it was worked out now, in how many milliseconds, and the thread's heap after, in bytes. */
export const Kept = Schema.Struct({ made: Schema.Boolean, ms: Schema.Number, heap: Schema.Number });

export class Planning extends RpcGroup.make(
  Rpc.make("Make", { payload: { key: Schema.String }, success: Kept }),
  Rpc.make("Order", { payload: { keys: Schema.Array(Schema.String) }, success: Schema.Array(Schema.String) }),
) {}

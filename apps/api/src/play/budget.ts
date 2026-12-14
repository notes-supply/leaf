import { Deferred, Effect, Latch, type Scope } from "effect";

import { writerWatch } from "../writer-watch.ts";
import { type Ask, type Job, weighed, whose } from "./lanes.ts";
import { nextSlice, TEND_WAITS } from "./slices.ts";

export const SLICE_NS = 2_000_000n;

export const budget = (nanos: () => bigint, scope: Scope.Scope) =>
  Effect.gen(function* () {
    const asks: Ask[] = [];
    const asked = yield* Latch.make(false);
    const turns = { waited: 0 };
    const nextAsk = () => {
      const weighing = asks.map(whose).map(weighed);
      const turn = nextSlice(weighing, turns.waited, TEND_WAITS);
      if (turn === null) return undefined;
      turns.waited = turn.waited;
      return asks.splice(turn.index, 1)[0];
    };
    yield* Effect.forkIn(
      Effect.gen(function* () {
        for (;;) {
          yield* asked.await;
          const ask = nextAsk();
          if (ask === undefined) {
            asked.closeUnsafe();
            continue;
          }
          const began = nanos();
          ask.job.waited += began - ask.asked;
          ask.job.request?.end("turn", began);
          const ran = yield* Effect.exit(Effect.sync(() => ask.work(() => nanos() - began < SLICE_NS)));
          const elapsed = nanos() - began;
          ask.job.simulated += elapsed;
          writerWatch.spent("tick", elapsed);
          ask.job.request?.spent("tick", began, elapsed);
          Deferred.doneUnsafe(ask.done, ran);
          yield* Effect.yieldNow;
        }
      }),
      scope,
    );
    return (job: Job, work: (more: () => boolean) => boolean) =>
      Effect.suspend(() => {
        const done = Deferred.makeUnsafe<boolean>();
        const at = nanos();
        job.request?.begin("turn", at);
        asks.push({ job, asked: at, work, done });
        asked.openUnsafe();
        return Deferred.await(done).pipe(Effect.tap(() => Effect.yieldNow));
      });
  });

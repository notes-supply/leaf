import type { Steps } from "@sequoia-leaf/factory/steps.ts";
import { Clock, Effect, Semaphore } from "effect";

import { writerWatch } from "../writer-watch.ts";
import { SLICE_NS } from "./budget.ts";
import type { Job } from "./lanes.ts";

// Waking all the reads on the same turn still makes a long pause. Let one
// reader advance at a time, and let the event loop run before the next.
// A list of neighbours can ask for many pictures at once. Only one of
// those short-lived yards needs to be expanded at a time.
const next = Semaphore.makeUnsafe(1);
const picture = Semaphore.makeUnsafe(1);

type Stage = "load" | "save" | "wiring" | "view" | "map";

export const inTurns = <A>(steps: Steps<A>, stage: Stage, job?: Job) =>
  Effect.gen(function* () {
    const clock = yield* Clock.Clock;
    const now = () => clock.monotonicTimeNanosUnsafe();
    let asked = now();
    const advance = next.withPermits(1)(
      Effect.andThen(
        Effect.yieldNow,
        Effect.sync(() => {
          const start = now();
          if (job) job.waited += start - asked;
          job?.request?.end("turn", start);
          let result;
          let elapsed;
          do {
            result = steps.next();
            elapsed = now() - start;
          } while (!result.done && elapsed < SLICE_NS);
          writerWatch.spent(stage, elapsed);
          if (job) {
            if (stage === "wiring") {
              job.simulated += elapsed;
              job.request?.spent("tick", start, elapsed);
            } else if (stage !== "view") {
              job.coded += elapsed;
              job.request?.spent("codec", start, elapsed);
            } else job.request?.spent("view", start, elapsed);
          }
          return result;
        }),
      ),
    );
    for (;;) {
      job?.request?.begin("turn", asked);
      const step = yield* advance;
      if (step.done) return step.value;
      asked = now();
    }
  });

export const stillInTurns = <A>(steps: Steps<A>) => picture.withPermits(1)(inTurns(steps, "map"));

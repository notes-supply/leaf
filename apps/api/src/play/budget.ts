/**
 * The play service's one budget of slices (`service.ts`): the slices its jobs ask for, run one at a
 * time, each for at most `SLICE_NS`, in the turns `nextSlice` gives them, with one turn of the thread
 * after each, so that whatever waits for it goes before the next.
 */
import { Deferred, Effect, Latch, type Scope } from "effect";

import { type Ask, type Job, weighed, whose } from "./lanes.ts";
import { nextSlice, TEND_WAITS } from "./slices.ts";

/**
 * How long one slice of running states on lasts, in nanoseconds; between two, the thread takes one
 * turn, so that whatever waits for it (a request, a room's tick, a timer) goes first. One slice runs
 * at a time for every state and every job together. Live's rooms answer every 16 ms, and a slice
 * can hold up each step of a move on its way: 2 ms keeps them as they are.
 */
export const SLICE_NS = 2_000_000n;

/**
 * The budget, its runner forked into `scope`: gives the one way a job asks for a slice. `nanos` is
 * the play service's clock that only goes forward.
 */
export const budget = (nanos: () => bigint, scope: Scope.Scope) =>
  Effect.gen(function* () {
    // The slices asked for, and how many players' slices a waiting tend has let go.
    const asks: Ask[] = [];
    const asked = yield* Latch.make(false);
    const turns = { waited: 0 };
    /** The slice to run next, taken from those asked for (`nextSlice`). */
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
          const ran = yield* Effect.exit(Effect.sync(() => ask.work(() => nanos() - began < SLICE_NS)));
          ask.job.simulated += nanos() - began;
          Deferred.doneUnsafe(ask.done, ran);
          // One turn of the thread: whatever waits for it runs before the next slice; with nothing
          // waiting, the next comes at once.
          yield* Effect.yieldNow;
        }
      }),
      scope,
    );
    /**
     * Runs `work` for a job when its slice comes, and says what it said: whether there is further
     * to go. The job goes on in a turn of its own: the slice's end wakes it at once, inside the turn
     * the slice ran in (Effect resumes a fiber where its wait is ended), which would otherwise hold
     * the thread for the slice and all the job does next.
     */
    return (job: Job, work: (more: () => boolean) => boolean) =>
      Effect.suspend(() => {
        const done = Deferred.makeUnsafe<boolean>();
        asks.push({ job, asked: nanos(), work, done });
        asked.openUnsafe();
        return Deferred.await(done).pipe(Effect.tap(() => Effect.yieldNow));
      });
  });

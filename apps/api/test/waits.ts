import { Clock, Duration, Effect, Fiber, Layer, Queue, References } from "effect";
import { TestClock } from "effect/testing";

// In milliseconds.
export const WITHIN = 15_000;

export interface Sleeps {
  made: number;
  readonly pending: Map<number, number>;
  readonly set: Queue.Queue<number>;
}

export const noSleeps = (): Sleeps => ({ made: 0, pending: new Map(), set: Effect.runSync(Queue.unbounded<number>()) });

export const telling = (clock: TestClock.TestClock, sleeps: Sleeps): TestClock.TestClock => ({
  ...clock,
  sleep: (duration) =>
    Effect.gen(function* () {
      const ends = clock.currentTimeMillisUnsafe() + Duration.toMillis(duration);
      const sleeping = yield* Effect.forkChild(
        clock.sleep(duration).pipe(Effect.provideService(References.PreventSchedulerYield, true)),
        { startImmediately: true },
      );
      sleeps.made += 1;
      const n = sleeps.made;
      sleeps.pending.set(n, ends);
      Queue.offerUnsafe(sleeps.set, n);
      return yield* Fiber.join(sleeping).pipe(Effect.ensuring(Effect.sync(() => void sleeps.pending.delete(n))));
    }),
});

export const tellingClock = <A, E, R>(sleeps: Sleeps, base: Layer.Layer<A, E, R>) =>
  Layer.effect(Clock.Clock)(TestClock.testClockWith((test) => Effect.succeed(telling(test, sleeps)))).pipe(
    Layer.provideMerge(base),
  );

export const asleepIn =
  (sleeps: Sleeps) =>
  (ms: number, after = 0) =>
    Effect.flatMap(Clock.currentTimeMillis, (now) => {
      const set = () => [...sleeps.pending].some(([n, ends]) => n > after && ends === now + ms);
      return TestClock.withLive(
        Effect.gen(function* () {
          while (!set()) yield* Queue.take(sleeps.set);
        }).pipe(Effect.timeout(Duration.millis(WITHIN))),
      );
    });

export const turnsUntil = (ok: () => boolean, what: string) =>
  Effect.gen(function* () {
    const by = performance.now() + WITHIN;
    while (!ok()) {
      if (performance.now() > by) return yield* Effect.die(new Error(`Not within ${WITHIN / 1000} s: ${what}`));
      yield* Effect.yieldNow;
    }
  });

export async function until(
  ok: () => boolean | Promise<boolean>,
  what: string,
  by = performance.now() + WITHIN,
): Promise<void> {
  if (await ok()) return;
  if (performance.now() > by) throw new Error(`Not within ${WITHIN / 1000} s: ${what}`);
  await Bun.sleep(1);
  return until(ok, what, by);
}

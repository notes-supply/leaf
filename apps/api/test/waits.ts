/**
 * How a test waits for Leaf: for the thing it steps past, never a fixed moment of the machine's time,
 * and with no assertion on real elapsed time.
 *
 * - On Effect's test clock, until Leaf has set the sleep a step of the clock is to wake, and it is not
 *   over (`telling`, `asleepIn`): a step taken before then would wake nothing. Where one of Leaf's
 *   loops sleeps to the same moment, the test counts the sleeps before what it waits on.
 * - For what Leaf does off the clock (a request at a stand-in, a fiber's work done), until a
 *   condition holds (`until`), looked at again every millisecond.
 *
 * Each gives up only past `WITHIN`, which no loaded runner takes for what these tests wait on, and
 * then says what never came.
 */
import { Clock, Duration, Effect, Fiber, Layer, Queue, References } from "effect";
import { TestClock } from "effect/testing";

/** How long a test waits for Leaf before it says what never came, in milliseconds. */
export const WITHIN = 15_000;

/**
 * The sleeps set on a test clock: how many so far (`made`, each numbered by it), those not over yet
 * with the moment each ends (`pending`, by number), and a line told each as it is set (`set`), which
 * wakes whoever waits for one.
 */
export interface Sleeps {
  made: number;
  readonly pending: Map<number, number>;
  readonly set: Queue.Queue<number>;
}

/** No sleeps yet. */
export const noSleeps = (): Sleeps => ({ made: 0, pending: new Map(), set: Effect.runSync(Queue.unbounded<number>()) });

/**
 * The test clock, keeping each sleep set on it in `sleeps` until it is over (woken or cut short). The
 * sleep is set by a fiber of its own that runs at once until it waits on the clock (`startImmediately`,
 * and never handing the thread on before: `PreventSchedulerYield`), so it is kept only once stepping
 * the clock to its moment wakes it, however late on a busy machine the sleeper got there.
 */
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

/** The test clock `base` makes, keeping each sleep set on it in `sleeps` (`telling`). */
export const tellingClock = <A, E, R>(sleeps: Sleeps, base: Layer.Layer<A, E, R>) =>
  Layer.effect(Clock.Clock)(TestClock.testClockWith((test) => Effect.succeed(telling(test, sleeps)))).pipe(
    Layer.provideMerge(base),
  );

/**
 * Waits until a sleep set on the test clock, not over, ends `ms` from now: one of those set after the
 * first `after` (`sleeps.made` as a test took it before what sets the sleep, so that one of Leaf's
 * loops sleeping to the same moment is never taken for it), or any. From then, stepping the clock
 * `ms` wakes it. How long Leaf takes to get there is the machine's to say, so it is waited for in real
 * time, for at most `WITHIN`.
 */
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

/**
 * Waits, a turn of the fibers at a time (`Effect.yieldNow`), until `ok()` holds: for what other fibers
 * do with no clock between, as forks run in the order they were made. Past `WITHIN` of real time,
 * fails, saying `what` never came.
 */
export const turnsUntil = (ok: () => boolean, what: string) =>
  Effect.gen(function* () {
    const by = performance.now() + WITHIN;
    while (!ok()) {
      if (performance.now() > by) return yield* Effect.die(new Error(`Not within ${WITHIN / 1000} s: ${what}`));
      yield* Effect.yieldNow;
    }
  });

/**
 * Waits until `ok()` holds, looked at again every millisecond of real time: how long Leaf takes to get
 * there is the machine's to say. Past `WITHIN`, fails, saying `what` never came.
 */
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

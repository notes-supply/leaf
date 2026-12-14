import { Deferred, Effect, Exit, Scope, Semaphore } from "effect";

type Kind = "relay" | "house" | "take" | "outpost" | "grow" | "holes";

// The outpost's worker and its turn live in the same scope, in that order of
// release. Return its answer now, but keep the turn until the worker closes
// (or stopping gives up on Bun's missing close event). Only cleanup detaches.
const closeAfterAnswer = <A, E, R>(work: Effect.Effect<A, E, R>) =>
  Effect.acquireUseRelease(
    Scope.make(),
    (scope) => Scope.provide(work, scope),
    (scope, exit) => Effect.asVoid(Effect.forkDetach(Scope.close(scope, exit), { uninterruptible: true })),
  );

// One turn across all players and both kinds of pool. Even a single region's
// pictures and the scratch space for a large yard take hundreds of MiB.
function landQueue() {
  const turn = Semaphore.makeUnsafe(1);
  let waiting = 0;
  let active: { kind: Kind; since: number } | null = null;
  let changed = Deferred.makeUnsafe<void>();
  const mark = (kind: Kind | null) =>
    Effect.sync(() => {
      active = kind === null ? null : { kind, since: performance.now() };
      Deferred.doneUnsafe(changed, Exit.void);
      changed = Deferred.makeUnsafe<void>();
    });

  const status = () => ({
    active: active && { kind: active.kind, ageMs: Math.round(performance.now() - active.since) },
    waiting,
  });

  // Keep the buyer's place in the one queue. A long job such as growing a
  // region can still turn them away. An earlier purchase, including the wait
  // for its worker to close, cannot. The holder can change while they wait.
  const blocked = Effect.forever(
    Effect.suspend(() => {
      const next = Deferred.await(changed);
      return active && active.kind !== "outpost" ? Effect.timeout(next, "2 seconds") : next;
    }),
  );
  const reserve = (kind: Kind) => {
    const take = turn.takeScoped(1);
    if (kind === "outpost") return Effect.raceFirst(take, blocked);
    // The claim page allows ten seconds. Leave eight for the home move itself.
    return kind === "take" ? Effect.timeout(take, "2 seconds") : take;
  };

  const run =
    (kind: Kind) =>
    <A, E, R>(work: Effect.Effect<A, E, R>) =>
      (kind === "outpost" ? closeAfterAnswer : Effect.scoped)(
        Effect.gen(function* () {
          yield* Effect.acquireUseRelease(
            Effect.sync(() => waiting++),
            () => reserve(kind),
            () => Effect.sync(() => waiting--),
          );
          yield* Effect.acquireRelease(mark(kind), () => mark(null));
          return yield* work;
        }),
      );
  return { status, run, drained: turn.withPermits(1)(Effect.void) };
}

export const landWorkers = landQueue();

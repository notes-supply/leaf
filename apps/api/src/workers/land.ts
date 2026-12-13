import { Effect, Semaphore } from "effect";

type Kind = "relay" | "house" | "take" | "outpost" | "grow" | "holes";

// One turn across all players and both kinds of pool. Even a single region's
// pictures and the scratch space for a large yard take hundreds of MiB.
function landQueue() {
  const turn = Semaphore.makeUnsafe(1);
  let waiting = 0;
  let active: { kind: Kind; since: number } | null = null;

  const status = () => ({
    active: active && { kind: active.kind, ageMs: Math.round(performance.now() - active.since) },
    waiting,
  });

  // The claim page allows ten seconds for the request. Leave eight for the
  // move itself. Only the wait expires, never a worker that has started.
  const run =
    (kind: Kind) =>
    <A, E, R>(work: Effect.Effect<A, E, R>) =>
      Effect.scoped(
        Effect.gen(function* () {
          const take = turn.takeScoped(1);
          yield* Effect.acquireUseRelease(
            Effect.sync(() => waiting++),
            () => (kind === "take" || kind === "outpost" ? Effect.timeout(take, "2 seconds") : take),
            () => Effect.sync(() => waiting--),
          );
          yield* Effect.acquireRelease(
            Effect.sync(() => {
              active = { kind, since: performance.now() };
            }),
            () =>
              Effect.sync(() => {
                active = null;
              }),
          );
          return yield* work;
        }),
      );
  return { status, run };
}

export const landWorkers = landQueue();

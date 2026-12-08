import { Clock, Context, type Duration, Effect, Layer } from "effect";

interface Part {
  readonly name: string;
  readonly at: number;
}

export class Stop extends Context.Service<
  Stop,
  {
    readonly next: (part: string) => Effect.Effect<void>;
  }
>()("leaf/Stop") {
  static readonly layer = (options: { readonly deadline: Duration.Input; readonly overdue: Effect.Effect<void> }) =>
    Layer.effect(
      Stop,
      Effect.gen(function* () {
        const scope = yield* Effect.scope;
        let began: number | null = null;
        let stopping: Part | null = null;
        const tookMs: Record<string, number> = {};
        const done = (now: number) => {
          if (stopping !== null) tookMs[stopping.name] = now - stopping.at;
          stopping = null;
        };
        const late = Effect.sleep(options.deadline).pipe(
          Effect.andThen(
            Effect.suspend(() =>
              Effect.logError("stop_overdue").pipe(
                Effect.annotateLogs({ waiting_for: stopping?.name ?? null, took_ms: { ...tookMs } }),
              ),
            ),
          ),
          Effect.andThen(options.overdue),
        );
        yield* Effect.addFinalizer(() =>
          Effect.gen(function* () {
            const now = yield* Clock.currentTimeMillis;
            if (began === null) return;
            done(now);
            yield* Effect.logInfo("stopped").pipe(Effect.annotateLogs({ total_ms: now - began, took_ms: tookMs }));
          }),
        );
        return Stop.of({
          next: (part) =>
            Effect.gen(function* () {
              const now = yield* Clock.currentTimeMillis;
              if (began === null) {
                began = now;
                yield* Effect.forkIn(late, scope);
              }
              done(now);
              stopping = { name: part, at: now };
            }),
        });
      }),
    );

  static readonly begins = (part: string) =>
    Layer.effectDiscard(
      Effect.gen(function* () {
        const stop = yield* Stop;
        yield* Effect.addFinalizer(() => stop.next(part));
      }),
    );
}

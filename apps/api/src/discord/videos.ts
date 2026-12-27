/**
 * The videos of pulls, the pictures and match clips of critters, and the rate card's pictures, made by the renderer
 * (`apps/town/src/video`) in a process of its own, started the first time one is asked for, at a lower priority than
 * Leaf's. It makes one at a time, so however many are asked for at once it takes about one core, and Leaf none: they
 * wait their turn, and past `most` waiting they get none (the answer is said in words). A renderer that fails or
 * stalls is stopped, and the next ask starts another. A critters' picture is kept by what it shows, so one drawn
 * before is only read; a match's clip is made each time, and its file deleted once it is read.
 */
import { readFileSync, rmSync } from "node:fs";

import type { PullsNote } from "@sequoia-leaf/pulls";
import type { BannerPerson } from "@sequoia-leaf/pulls/wire.ts";
import { Clock, Context, Duration, Effect, Exit, Layer, Option, Queue, Schema, Scope, Semaphore, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import type { RatesPicture } from "../announce/rate-board.ts";
import { AppConfig } from "../config.ts";
import type { FightClip, Picture } from "./critter-cards.ts";

/** A roll, as the renderer draws it (`apps/town/src/video/render.ts`). */
export interface Roll {
  readonly at: number;
  readonly pool: string;
  readonly people: readonly BannerPerson[];
  readonly skins: Readonly<Record<string, string>>;
  readonly notes: readonly PullsNote[];
}

export type Want = "video" | "still";

export interface Made {
  readonly want: Want;
  readonly bytes: Uint8Array;
}

/** How long the renderer has to start, and to make one video: a 10-pull drawn from nothing took 4 s on 10 Dec. */
const STARTS_WITHIN = Duration.seconds(30);
const MAKES_WITHIN = Duration.seconds(60);
/** The renderer holds about 430 MB while it runs (10 Dec): it is stopped after this long with no roll to make. */
const IDLE_FOR = Duration.minutes(10);

const Answer = Schema.Union([
  Schema.Struct({ ready: Schema.Literal(true) }),
  Schema.Struct({ id: Schema.String, file: Schema.String }),
  Schema.Struct({ id: Schema.String, error: Schema.String }),
]);
const readAnswer = Schema.decodeUnknownOption(Schema.fromJsonString(Answer));

interface Running {
  readonly ask: (line: string) => Effect.Effect<Option.Option<typeof Answer.Type>>;
  readonly scope: Scope.Closeable;
}

export class Renderer extends Context.Service<
  Renderer,
  {
    /** A roll's video or picture of what came out; none if `most` are already waiting, or it could not be made. */
    readonly make: (want: Want, roll: Roll, most: number) => Effect.Effect<Made | null>;
    /** A critters' picture, as a PNG; none if `most` are already waiting, or it could not be made. */
    readonly picture: (picture: Picture, most: number) => Effect.Effect<Uint8Array | null>;
    /** One of the rate card's pictures (`announce/rate-board.ts`), as a PNG; none as for a critters' picture. */
    readonly rateCard: (picture: RatesPicture, most: number) => Effect.Effect<Uint8Array | null>;
    /** A match's clip, as an MP4; none if `most` are already waiting, or it could not be made. */
    readonly fight: (fight: FightClip, most: number) => Effect.Effect<Uint8Array | null>;
  }
>()("leaf/Renderer") {
  static readonly layer = Layer.effect(
    Renderer,
    Effect.gen(function* () {
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const { videos } = yield* AppConfig;
      const life = yield* Effect.scope;
      const turn = yield* Semaphore.make(1);
      const state: { running: Running | null; waiting: number; asked: number; used: number } = {
        running: null,
        waiting: 0,
        asked: 0,
        used: 0,
      };

      const start = Effect.gen(function* () {
        const scope = yield* Scope.fork(life);
        const handle = yield* spawner
          .spawn(
            // Niced, so a turn of the game's thread always comes before a picture.
            ChildProcess.make("nice", ["-n", "10", process.execPath, videos.renderer], {
              env: { LEAF_VIDEO_KEPT: videos.kept },
              extendEnv: true,
            }),
          )
          .pipe(Scope.provide(scope));
        const said = yield* Queue.unbounded<string>();
        const asks = yield* Queue.unbounded<string>();
        yield* handle.stdout.pipe(
          Stream.decodeText,
          Stream.splitLines,
          Stream.runForEach((line) => Queue.offer(said, line)),
          Effect.ignore,
          Effect.forkIn(scope),
        );
        yield* Stream.fromQueue(asks).pipe(
          Stream.map((line) => `${line}\n`),
          Stream.encodeText,
          Stream.run(handle.stdin),
          Effect.ignore,
          Effect.forkIn(scope),
        );
        const next = Queue.take(said).pipe(Effect.map(readAnswer));
        const ask = (line: string) =>
          Queue.offer(asks, line).pipe(
            Effect.andThen(next),
            Effect.timeoutOption(MAKES_WITHIN),
            Effect.map(Option.flatten),
          );
        const ready = yield* next.pipe(Effect.timeoutOption(STARTS_WITHIN), Effect.map(Option.flatten));
        if (Option.isNone(ready) || !("ready" in ready.value)) {
          yield* Scope.close(scope, Exit.void);
          return yield* Effect.fail(new Error("The renderer did not start"));
        }
        return { ask, scope } satisfies Running;
      });

      const stop = Effect.suspend(() => {
        const running = state.running;
        state.running = null;
        return running === null ? Effect.void : Scope.close(running.scope, Exit.void);
      });

      yield* Effect.sleep(Duration.minutes(1)).pipe(
        Effect.andThen(
          turn.withPermits(1)(
            Effect.flatMap(Clock.currentTimeMillis, (now) =>
              state.running !== null && now - state.used >= Duration.toMillis(IDLE_FOR) ? stop : Effect.void,
            ),
          ),
        ),
        Effect.forever,
        Effect.forkIn(life),
      );

      /** Asks the renderer for `want`, drawing `what`, and reads the file it wrote. */
      const made = (
        want: Want | "picture" | "fight",
        what: { readonly roll: Roll } | { readonly picture: Picture | RatesPicture } | { readonly fight: FightClip },
      ) =>
        Effect.gen(function* () {
          state.used = yield* Clock.currentTimeMillis;
          state.running ??= yield* start;
          const id = `${Date.now().toString(36)}-${++state.asked}`;
          const answer = yield* state.running.ask(JSON.stringify({ id, want, ...what }));
          if (Option.isNone(answer) || "ready" in answer.value || answer.value.id !== id) {
            yield* Effect.logWarning("discord_video_stalled");
            yield* stop;
            return null;
          }
          if ("error" in answer.value) {
            yield* Effect.logWarning("discord_video_failed").pipe(Effect.annotateLogs({ error: answer.value.error }));
            return null;
          }
          const file = answer.value.file;
          const bytes = yield* Effect.sync(() => {
            try {
              return new Uint8Array(readFileSync(file));
            } finally {
              rmSync(file, { force: true });
            }
          });
          return bytes;
        }).pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("discord_video_failed", cause).pipe(Effect.andThen(stop), Effect.as(null)),
          ),
        );

      /** `ask` in its turn, or null past `most` waiting. */
      const inTurn = <A>(most: number, ask: Effect.Effect<A | null>) =>
        Effect.suspend(() => {
          if (state.waiting >= most) return Effect.succeed(null);
          state.waiting += 1;
          return turn
            .withPermits(1)(ask)
            .pipe(Effect.ensuring(Effect.sync(() => void (state.waiting -= 1))));
        });

      return Renderer.of({
        make: (want, roll, most) =>
          inTurn(
            most,
            made(want, { roll }).pipe(
              Effect.map((bytes) => (bytes === null ? null : ({ want, bytes } satisfies Made))),
            ),
          ),
        picture: (picture, most) => inTurn(most, made("picture", { picture })),
        rateCard: (picture, most) => inTurn(most, made("picture", { picture })),
        fight: (fight, most) => inTurn(most, made("fight", { fight })),
      });
    }),
  );
}

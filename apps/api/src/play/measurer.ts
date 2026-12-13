// What a state asks Leaf to do off the thread that serves (`asked.ts`), done: each ask taken in turn, measured in a
// worker (`workers/measuring.ts`), and what the worker made of it put on the player's state in their lane (`Play.place`,
// standing where it stands), where it lands at a tick both Leaf and the page see (`Game.answered`). A failure is
// logged and let go: the state asks again after its next batch.
import { Context, Effect, Layer } from "effect";

import { measureInWorker } from "../workers/measuring.ts";
import { Asked, type AskedFor } from "./asked.ts";
import { Play } from "./service.ts";

export class Measurer extends Context.Service<Measurer, { readonly measured: Effect.Effect<number> }>()(
  "leaf/Measurer",
) {
  static readonly layer = Layer.effect(
    Measurer,
    Effect.gen(function* () {
      const asked = yield* Asked;
      const play = yield* Play;
      let done = 0;
      const answer = (a: AskedFor) =>
        Effect.gen(function* () {
          const made = yield* measureInWorker(a.ask.work);
          const placed = yield* play.place(
            a.playing,
            a.played,
            (text, bodies) =>
              Effect.sync(() => {
                const next = a.played.answered(text, bodies, a.ask.key, made.result);
                return next === null
                  ? { refused: "unreadable", why: "It does not read" }
                  : { text: next, stays: true as const };
              }),
            Effect.void,
          );
          if (placed.status !== "placed")
            yield* Effect.logWarning("A design measured could not be put on its yard", placed);
          done++;
        }).pipe(
          Effect.catchCause((cause) =>
            Effect.logError("A design could not be measured (Leaf asks again later)", cause),
          ),
          Effect.ensuring(asked.done(a)),
        );
      yield* Effect.forkScoped(Effect.forever(Effect.flatMap(asked.take, answer)));
      return Measurer.of({ measured: Effect.sync(() => done) });
    }),
  );
}

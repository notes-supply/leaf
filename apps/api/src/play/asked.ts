// Work a game's state asks Leaf to do off the thread that serves (`Game.asks`: a Works design to measure), queued as
// batches and placings are written (`service.ts`) and done one at a time by whoever takes them (`measurer.ts`). A
// player has at most one ask waiting or under way: another is asked again once that lands, as the state then asks.
import type { Ask } from "@sequoia-leaf/core";
import { Context, Effect, Layer, Queue } from "effect";

import type { Played } from "./games.ts";
import type { Playing } from "./service.ts";

/** One ask, with whose state asked it and of which game. */
export interface AskedFor {
  readonly playing: Playing;
  readonly played: Played;
  readonly ask: Ask;
}

const keyOf = (a: { readonly playing: Playing; readonly played: Played }): string =>
  `${a.played.id}:${a.playing.playerId}`;

export class Asked extends Context.Service<
  Asked,
  {
    /** Queues an ask, where the player has none waiting or under way. */
    readonly offer: (a: AskedFor) => Effect.Effect<void>;
    /** The next ask, waiting for one. */
    readonly take: Effect.Effect<AskedFor>;
    /** The player's ask done with, landed or failed: they may ask again. */
    readonly done: (a: AskedFor) => Effect.Effect<void>;
  }
>()("leaf/Asked") {
  static readonly layer = Layer.effect(
    Asked,
    Effect.gen(function* () {
      const queue = yield* Queue.unbounded<AskedFor>();
      const open = new Set<string>();
      return Asked.of({
        offer: (a) =>
          Effect.suspend(() => {
            const key = keyOf(a);
            if (open.has(key)) return Effect.void;
            open.add(key);
            return Queue.offer(queue, a).pipe(Effect.asVoid);
          }),
        take: Queue.take(queue),
        done: (a) => Effect.sync(() => void open.delete(keyOf(a))),
      });
    }),
  );
}

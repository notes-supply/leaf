// Bun (1.4.5) starts a worker slowly now and then, or never (a timer of the worker's own does not wake it).
import { playerId } from "@sequoia-leaf/core";
import { FACTORY } from "@sequoia-leaf/factory";
import { Context, Effect, Exit, Layer, Scope } from "effect";

import { type Catchups, catchupsOf, CatchupWorkers } from "../src/play/catchup.ts";
import type { SliceAsked, Sliced } from "../src/play/tending.ts";

const TRIES = 6;

export async function warmCatchups(): Promise<{ readonly catchups: Catchups; readonly close: () => Promise<void> }> {
  const scope = Effect.runSync(Scope.make());
  const close = () => Effect.runPromise(Scope.close(scope, Exit.void));
  const context = await Effect.runPromise(Layer.buildWithScope(catchupsOf(1), scope));
  const catchups = Context.get(context, CatchupWorkers);
  if (catchups === null) throw new Error("No catch-up workers were made");
  const player = playerId("70000000-0000-4000-8000-000000000001");
  const at = Date.UTC(2026, 11, 6);
  const yard = FACTORY.create({
    now: at,
    player: { id: player, guest: false },
    seed: 1,
    room: 0,
    awards: [],
    postcards: {},
  });
  const asked = {
    game: FACTORY.id,
    player,
    guest: false,
    text: FACTORY.encode(yard),
    postcard: null,
    due: false,
    at: at + 60_000,
    awards: [],
    room: 0,
    records: {},
    id: 0,
    ms: 60_000,
  };
  for (let tries = 1; ; tries++) {
    // oxlint-disable-next-line no-await-in-loop -- a worker given up, the next one started, in turn
    const tended = await Effect.runPromiseExit(
      Effect.scoped(
        Effect.flatMap(
          catchups.turn(0, () => ({ waiting: false, begun: false, left: 0, seq: 0 })),
          (turn) => turn.slice(asked),
        ),
      ),
    );
    if (Exit.isSuccess(tended)) return { catchups, close };
    if (tries === TRIES) {
      // oxlint-disable-next-line no-await-in-loop -- once, as it gives up
      await close();
      throw new Error(`No catch-up worker answered in ${TRIES} starts`);
    }
  }
}

export const slicesWatched = (
  real: Catchups,
  watch: (asked: SliceAsked, slice: Effect.Effect<Sliced, unknown>) => Effect.Effect<Sliced, unknown>,
): Catchups => ({
  ...real,
  turn: (id, weigh) =>
    Effect.map(real.turn(id, weigh), (turn) => ({ ...turn, slice: (asked) => watch(asked, turn.slice(asked)) })),
});

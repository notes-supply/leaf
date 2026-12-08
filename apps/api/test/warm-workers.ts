/**
 * One pool of catch-up workers for a whole file's tests, started once and warmed: its worker has
 * answered a catch-up before any test counts anything, and each test's Leaf is given it (`Fakes`'
 * `catchup`) in place of a pool of its own.
 *
 * Bun (1.4.5) starts a worker slowly now and then, or never: at a load of 60 to 90, 200 starts here
 * were 50 ms from loading to their first word at the median, but 10 took past five seconds and 5 to
 * 9 never spoke in thirty (a timer of the worker's own does not wake it). Leaf gives such a worker up
 * after `READY_WITHIN_MS` and starts another, and what it was asked is done again: right for Leaf,
 * and a read or a job more than a test that counts them expects. Started here, a worker that is slow
 * or never speaks is given up before any test begins, and a file starts one worker, not one a test.
 */
import { playerId } from "@sequoia-leaf/core";
import { FACTORY } from "@sequoia-leaf/factory";
import { Context, Effect, Exit, Layer, Scope } from "effect";

import { type Catchups, catchupsOf, CatchupWorkers } from "../src/play/catchup.ts";
import type { SliceAsked, Sliced } from "../src/play/tending.ts";

/** How many workers in a row may fail the warming catch-up (each given up, and another started) before it is given up. */
const TRIES = 6;

/** A pool of one catch-up worker that has answered a catch-up; and how to stop it. */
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

/**
 * The catch-up workers `real`, each slice of theirs run through `watch`: given what was asked and the
 * slice itself (run on the worker the turn holds), for a test to count, time, hold or fail it.
 */
export const slicesWatched = (
  real: Catchups,
  watch: (asked: SliceAsked, slice: Effect.Effect<Sliced, unknown>) => Effect.Effect<Sliced, unknown>,
): Catchups => ({
  ...real,
  turn: (id, weigh) =>
    Effect.map(real.turn(id, weigh), (turn) => ({ ...turn, slice: (asked) => watch(asked, turn.slice(asked)) })),
});

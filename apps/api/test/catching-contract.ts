/**
 * A yard still catching up, in the game's contract (`game-contract.test.ts`): the real route answering
 * a member's read 202 `catching_up` on a Leaf with one catch-up worker, their yard kept a day ago and
 * one slice of its catch-up done. The kit reads it (`play.test.ts`). Its slices are of 31 ticks each
 * (`sliceMs` 0: the clock read at every 32nd step, and found past), so the answer is the same every time.
 */
import { CATCHING_UP, playerId } from "@sequoia-leaf/core";
import { FACTORY, here } from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { Effect } from "effect";

import type { Catchups } from "../src/play/catchup.ts";
import { TEND_AFTER } from "../src/play/tending.ts";
import { fakeBackend, HOUR, sessionOf, testLeaf } from "./support.ts";
import { until } from "./waits.ts";
import { slicesWatched } from "./warm-workers.ts";

/** One call as the contract keeps it: the request with the header that says the page takes `catching_up`. */
interface Exchange {
  readonly request: { readonly method: string; readonly path: string; readonly headers: Record<string, string> };
  readonly status: number;
  readonly body: unknown;
}

const alice = playerId("10000000-0000-0000-0000-000000000001");

/** Alice's read of her yard while it catches up, its second slice held until the read is answered. */
export async function catchingExchanges(
  now: number,
  record: (name: string, exchange: Exchange) => void,
): Promise<void> {
  const held = Promise.withResolvers<void>();
  const slices = { asked: 0 };
  const catchup = (real: Catchups | null): Catchups | null =>
    real &&
    slicesWatched(real, (_, slice) =>
      Effect.suspend(() =>
        slices.asked++ === 0
          ? slice
          : Effect.andThen(
              Effect.promise(() => held.promise),
              slice,
            ),
      ),
    );
  const { fetcher } = fakeBackend({ "alice-token": () => Response.json(sessionOf(alice, "Alice", "CAPTAIN")) });
  const leaf = testLeaf({ now }, fetcher, { playWorkers: 1 }, { catchup, pace: { sliceMs: 0, answerMs: 50 } });
  const app = leaf.app();
  // A yard of the members' median size kept a day ago, its owner gone since.
  const yard = staged("mid");
  yard.seen = here(yard);
  yard.at = now - 24 * HOUR;
  const state = FACTORY.encode(yard);
  await leaf.query(
    (sql) => sql`
      INSERT INTO play_state (player_id, game, rev, state, updated_at, due_at)
      VALUES (${alice}, 'works', 1, ${state}, ${yard.at}, ${yard.at + TEND_AFTER})
    `,
  );
  const path = "/v1/game/play/works";
  const takes = { [CATCHING_UP.header]: CATCHING_UP.value };
  const ask = async (): Promise<Exchange> => {
    const res = await app.request(path, { headers: { Cookie: "seq_session=alice-token", ...takes } });
    return { request: { method: "GET", path, headers: takes }, status: res.status, body: await res.json() };
  };
  try {
    // The first read begins the catch-up; the second is answered once its first slice is kept.
    await ask();
    await until(() => slices.asked >= 2, "the first slice kept");
    record("GET /v1/game/play/{game}, catching up", await ask());
  } finally {
    held.resolve();
    await app.dispose();
    await leaf.dispose();
  }
}

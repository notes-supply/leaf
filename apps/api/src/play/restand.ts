import { gameId } from "@sequoia-leaf/core";
import { Effect } from "effect";

import type { JobRun } from "../metrics.ts";
import { type Bodies, GAMES, type Held, type Played, unreadable } from "./games.ts";
import { PlayStore } from "./store.ts";

export const RESTANDS_A_RUN = 2000;

const NOT_READ: { readonly held: Held | null; readonly so: string } = { held: null, so: "it stands as it stood" };

const readOf = (played: Played, state: string, bodies: Bodies) => {
  const [missing] = played.missing(state).filter((id) => !bodies.has(id));
  return {
    held: played.read(state, null, bodies),
    so:
      missing === undefined
        ? NOT_READ.so
        : `it names the land record ${missing}, which Leaf does not have; ${NOT_READ.so}`,
  };
};

// A standing is only ever put right, never made; one a newer Leaf wrote is not worked out at all, for that Leaf.
export const restandAll = Effect.gen(function* () {
  const store = yield* PlayStore;
  const unstood = yield* store.unstood(RESTANDS_A_RUN);
  for (const { playerId, game, rev, state } of unstood) {
    const id = gameId(game);
    const bodies = id === undefined ? new Map<string, string>() : yield* store.lands(GAMES[id].missing(state));
    const { held, so } = id === undefined || rev === 0 ? NOT_READ : readOf(GAMES[id], state, bodies);
    if (id !== undefined && held === null && GAMES[id].newer(state)) continue;
    if (id !== undefined && rev > 0 && held === null) yield* unreadable(game, playerId, rev, so);
    yield* store.restand(playerId, game, rev, held?.standing() ?? null);
    yield* Effect.yieldNow;
  }
  const run: JobRun = unstood.length > 0 ? "done" : "idle";
  return run;
});

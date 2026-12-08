import { Effect } from "effect";

import type * as Body from "../api/schemas.ts";
import type { Seen } from "./here.ts";
import { Visits } from "./visits.ts";

const iso = (at: number) => new Date(at).toISOString();
const seenJson = (player: Seen) => ({
  id: player.playerId,
  username: player.username,
  place: player.place,
  ...(player.camp === null ? {} : { camp_owner: player.camp.playerId, camp_owner_name: player.camp.name }),
  guest: player.guest,
  seen_at: iso(player.seenAt),
});

export const whoIsAbout = Effect.fnUntraced(function* (now: number) {
  const visits = yield* Visits;
  const { at, here, acted } = yield* visits.lists(now);
  return {
    at: iso(at),
    present: here.present.map((player) => {
      const did = acted.get(player.playerId);
      return {
        ...seenJson(player),
        live: player.live,
        since: iso(player.since),
        acted_at: did === undefined ? null : iso(did),
      };
    }),
    resting: here.resting.map(seenJson),
    gone: here.gone.map(seenJson),
  } satisfies typeof Body.Present.Type;
});

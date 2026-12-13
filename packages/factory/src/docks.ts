/**
 * The docks of cart routes between yards (`routes.ts`) come with a player's first outpost and go with
 * their last, and the unpacker with them, which opens the loads a seam's gatherers fill
 * (`kinds/unpacker.ts`). A loading dock alone, which sends to towns, opens with tier 2's commission as well.
 */
import { CARTDOCK, LOADING, type Open, UNPACKER } from "./tables.ts";

/** What is open with the docks too, for a player holding `outposts` outposts: the same, or a new value opened to them where there is one. */
export function withDocks(open: Open, outposts: number): Open {
  if (outposts === 0) return open;
  const kinds = Uint8Array.from(open.kinds);
  kinds[LOADING] = kinds[CARTDOCK] = kinds[UNPACKER] = 1;
  return { ...open, kinds };
}

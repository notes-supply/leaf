/**
 * The docks of cart routes (`routes.ts`, `docs/COUNTRY.md` 10) come with a player's first outpost and
 * go with their last: no goal opens them, so nobody has them while the country is shut.
 */
import { CARTDOCK, LOADING, type Open } from "./tables.ts";

/** What is open with the docks too, for a player holding `outposts` outposts: the same, or a new value opened to them where there is one. */
export function withDocks(open: Open, outposts: number): Open {
  if (outposts === 0) return open;
  const kinds = Uint8Array.from(open.kinds);
  kinds[LOADING] = kinds[CARTDOCK] = 1;
  return { ...open, kinds };
}

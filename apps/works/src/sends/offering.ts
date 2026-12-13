/**
 * A loading dock's "Send to…": the towns Leaf told the yard of that a cart from your home can reach, picked on the map
 * (`country/pick.ts`), and the pick sending the dock there by the rules' own command (`send`), done on the page's copy
 * at once and sent to Leaf with the rest. Its refusal is said on the town's card; done, the map goes and the feed says
 * when the first cart leaves. Where the dock may send nowhere, why is said instead, and the map is not opened.
 */
import type { PickTown } from "../country/pick.ts";
import { CARTS_WAIT_WORDS } from "../kinds/route-card.ts";
import { feed } from "../ui/notes.ts";
import { doNow } from "../yard.ts";
import { sendsOf } from "./docks.ts";

/** Opens the map's picker on the towns (`country/pick.ts`'s `townsAsk`, set once the map is open, `wired.ts`): false where there is no map. */
export const sendHooks: { pick: (towns: readonly PickTown[], send: (t: PickTown) => string | null) => boolean } = {
  pick: () => false,
};

/**
 * Opens "Send to…" for the loading dock on tile (`x`, `y`) of the yard you build in (its card's button): the map, to
 * pick a town on. Null once it is open; else why it cannot be.
 */
export function sendFrom(x: number, y: number): string | null {
  const { towns, refused } = sendsOf(x, y);
  if (towns.length === 0) return "Take a home on the map first: carts go from its gate along the roads.";
  if (refused !== null) return refused;
  const open = sendHooks.pick(towns, (t) => {
    const did = doNow({ do: "send", town: t.town, x, y });
    if ("refused" in did) return `${did.why}.`;
    feed(`The dock sends to ${t.name}. The first cart leaves in ${CARTS_WAIT_WORDS}.`, "gold");
    return null;
  });
  return open ? null : "Carts are sent to a town from the map, which is not open here.";
}

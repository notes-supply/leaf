/**
 * A loading dock's "Send to…": the towns Leaf told the yard of that a cart from your home can reach, and your other
 * yards, picked on the map (`country/pick.ts`); the pick sending the dock to a town (`send`) or joining it to the cart
 * dock of a yard of yours (`join`) by the rules' own commands, done on the page's copy at once and sent to Leaf with the
 * rest. A refusal is said on the place's card; done, the map goes and the feed says when the first cart leaves. Only
 * your home's docks send to towns: an outpost's go to your other yards alone. Where the dock may send nowhere, why is
 * said instead, and the map is not opened.
 */
import { at, deckAt, sendsFrom, yardAt } from "@sequoia-leaf/factory";

import type { PickTown, PickYard, SendOffer } from "../country/pick.ts";
import { CARTS_WAIT_WORDS } from "../kinds/route-card.ts";
import { S } from "../state.ts";
import { feed } from "../ui/notes.ts";
import { yourSite } from "../world-known.ts";
import { doNow } from "../yard.ts";
import { nameWords } from "../yours.ts";
import { chooseDock, joinsOf, sendsOf } from "./docks.ts";

/** Opens the map's picker on what a dock can send to (`country/pick.ts`'s `sendAsk`, set once the map is open, `wired.ts`): false where there is no map. */
export const sendHooks: { pick: (offer: SendOffer) => boolean } = { pick: () => false };

/** How a sentence names a yard of yours it sends to: "home", "the outpost in Stonehill". */
const toWords = (name: string): string =>
  name === "Home" ? "home" : `the ${name.charAt(0).toLowerCase()}${name.slice(1)}`;

/**
 * Opens "Send to…" for the loading dock on tile (`x`, `y`) of the yard you build in (its card's button): the map, to
 * pick a town or a yard of yours on. Null once it is open; else why it cannot be.
 */
export function sendFrom(x: number, y: number, direct?: number | null): string | null {
  // A hoist has just one other end. It never needs a gate or a map marker.
  if (direct !== undefined) {
    const { why, yards } = sendsFrom(S.home, S.world.site, at(S.world, x, y));
    if (why) return why;
    const dest = yards.find((o) => o.site === direct);
    if (!dest) return "There is no yard there.";
    if (dest.why) return dest.why + ".";
    return sendToYard(x, y, { site: direct, docks: dest.docks, name: nameWords(direct) });
  }
  const atHome = S.world.site === null;
  const towns = atHome ? sendsOf(x, y) : { towns: [], refused: null };
  const yards = S.home.outposts.length > 0 ? joinsOf(x, y) : { yards: [], refused: null };
  const [toTowns, toYards] = [towns.refused === null ? towns.towns : [], yards.refused === null ? yards.yards : []];
  if (toTowns.length === 0 && toYards.length === 0) {
    if (towns.refused !== null || yards.refused !== null) return towns.refused ?? yards.refused;
    return "Take a home on the map first: carts go from its gate along the roads.";
  }
  const offer: SendOffer = {
    from: yourSite(S.world.site),
    towns: toTowns,
    yards: toYards,
    send: (t: PickTown) => {
      const did = doNow({ do: "send", town: t.town, x, y });
      if ("refused" in did) return `${did.why}.`;
      feed(`The dock sends to ${t.name}. The first cart leaves in ${CARTS_WAIT_WORDS}.`, "gold");
      return null;
    },
    join: (to: PickYard) => sendToYard(x, y, to),
  };
  return sendHooks.pick(offer) ? null : "Carts are sent from the map, which is not open here.";
}

/** Paths from the map and the hoist both offer the ordinary choice of cart docks. */
function sendToYard(x: number, y: number, to: Pick<PickYard, "site" | "name" | "docks">): string | null {
  const there = yardAt(S.home, to.site);
  const first = to.docks[0];
  if (!there || first === undefined) return "Build a cart dock there first.";
  const join = (i: number): string | null => {
    const drop = { x: i % there.land.w, y: Math.floor(i / there.land.w) };
    const did = doNow({ do: "join", x, y, to: to.site, drop });
    if ("refused" in did) return `${did.why}.`;
    feed(
      `The dock sends to ${deckAt(to.site) ? to.name : toWords(to.name)}. The first cart leaves in ${CARTS_WAIT_WORDS}.`,
      "gold",
    );
    return null;
  };
  if (to.docks.length === 1) return join(first);
  chooseDock(there, to.docks, null, (i) => {
    const why = join(i);
    if (why) feed(why);
  });
  return null;
}

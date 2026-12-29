import { yardAt } from "@sequoia-leaf/factory";

import type { PickYard, SendOffer } from "../country/pick.ts";
import { CARTS_WAIT_WORDS } from "../kinds/route-card.ts";
import { S } from "../state.ts";
import { feed } from "../ui/notes.ts";
import { yourSite } from "../world-known.ts";
import { doNow } from "../yard.ts";
import { chooseDock, joinsOf } from "./docks.ts";

/** Opens the map's picker on what a dock can send to (`country/pick.ts`'s `sendAsk`, set once the map is open, `wired.ts`): false where there is no map. */
export const sendHooks: { pick: (offer: SendOffer) => boolean } = { pick: () => false };

/** How a sentence names a yard of yours it sends to: "home", "the outpost in Stonehill". */
const toWords = (name: string): string =>
  name === "Home" ? "home" : `the ${name.charAt(0).toLowerCase()}${name.slice(1)}`;

export function sendFrom(x: number, y: number): string | null {
  const { yards, refused } = joinsOf(x, y);
  if (refused || !yards.length) return refused ?? "Take an outpost first.";
  const offer: SendOffer = {
    yards,
    from: yourSite(S.world.site),
    join: (to: PickYard) => {
      const there = yardAt(S.home, to.site);
      const first = to.docks[0];
      if (!there || first === undefined) return "Build a cart dock there first.";
      const join = (i: number): string | null => {
        const drop = { x: i % there.land.w, y: Math.floor(i / there.land.w) };
        const did = doNow({ do: "join", x, y, to: to.site, drop });
        if ("refused" in did) return `${did.why}.`;
        feed(`The dock sends to ${toWords(to.name)}. The first cart leaves in ${CARTS_WAIT_WORDS}.`, "gold");
        return null;
      };
      if (to.docks.length === 1) return join(first);
      chooseDock(there, to.docks, null, (i) => {
        const why = join(i);
        if (why) feed(why);
      });
      return null;
    },
  };
  return sendHooks.pick(offer) ? null : "Carts are sent from the map, which is not open here.";
}

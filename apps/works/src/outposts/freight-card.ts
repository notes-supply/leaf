/** Follow what comes out of the ground, then the cart that carries it. */
import { BELT, GATHERING, type Item, ITEM_INFO, KIND_INFO, LOADING } from "@sequoia-leaf/factory";
import { link, mentions, thing } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { whole } from "@sequoia-leaf/kit/say.ts";

import { dockLink } from "../sends/ends.ts";
import { cartRef } from "../sends/road.ts";
import { itemRef, machineMention } from "../ui/refs.ts";
import type { Freight } from "./freight.ts";

const good = (item: Item) => thing(itemRef(item), { name: ITEM_INFO[item]?.name ?? "" });

export function freightRows(freight: Freight | null): HTMLElement {
  const routes = freight?.routes ?? [];
  const gatherer = machineMention(GATHERING);
  const dock = machineMention(LOADING);
  const purpose = routes.length
    ? `A ${gatherer.name} works the seams.`
    : `Put a ${gatherer.name} on a seam. Belt its loads into a ${dock.name} and press Send to…`;
  return el(
    "div",
    "c-goods c-freight",
    {},
    el("p", "k-read", {}, ...mentions(purpose, [gatherer, machineMention(BELT), dock])),
    ...(freight?.seams ?? []).map(({ thing: deposit, load, now, all }) =>
      el(
        "div",
        "k-col k-tight",
        {},
        el(
          "div",
          "k-row k-wrap",
          {},
          good(deposit),
          el("span", "k-dim", { text: `${whole(now)} of ${whole(all)} tiles cleared` }),
        ),
        load === null ? null : el("div", "", {}, good(load)),
      ),
    ),
    ...routes.map(({ id, from, to }) => {
      const route = el("span", "k-named", { text: "Cart route" });
      link(route, cartRef(id));
      return el(
        "div",
        "k-col k-tight",
        {},
        el("div", "", {}, dockLink(from, KIND_INFO[LOADING]?.name), " · ", from.where),
        el("div", "", {}, route, " to ", dockLink(to), " · ", to.where),
      );
    }),
  );
}

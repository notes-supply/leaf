/** The cart offered on the map. One row per good, even when the order and building both take it. */
import { CART_HOLDS, ITEM_INFO, LOADING, MILLI } from "@sequoia-leaf/factory";
import { mentions, thing } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { whole } from "@sequoia-leaf/kit/say.ts";

import { itemRef, machineMention } from "../ui/refs.ts";
import { paid, type Sale } from "./prices.ts";
import { freeRoute } from "./road.ts";

/** A price for a full cart of this one good, not all the goods together. */
function terms(s: Sale): string {
  const part =
    s.ordered > 0
      ? s.ordered < CART_HOLDS
        ? `Order · ${whole(s.ordered)} at ${paid(MILLI)}, then ${paid(s.each)} each`
        : `Order · ${whole(s.left)} left at ${paid(MILLI)} each`
      : `${s.building ? "Building · " : ""}${paid(s.each)} each`;
  return s.onLine ? `On your line · ${part}` : part;
}

export function sellTo(length: number, goods: readonly Sale[]): HTMLElement {
  const dock = machineMention(LOADING);
  const list = el(
    "div",
    "c-goods c-sale k-look-lines",
    {},
    el("p", "k-read", {}, ...mentions(`Sell goods from a ${dock.name}.`, [dock])),
    freeRoute(length),
  );
  if (!goods.length) return list;
  list.append(
    el(
      "div",
      "c-pair",
      {},
      el("span", "k-label", { text: `Cart of ${whole(CART_HOLDS)}` }),
      el("span", "k-label", { text: "Pays now" }),
    ),
    ...goods.map((g) =>
      el(
        "div",
        "cart-sale",
        {},
        thing(itemRef(g.item), { name: ITEM_INFO[g.item]?.name ?? "", count: paid(g.total) }),
        el("div", "k-s k-dim", { text: terms(g) }),
      ),
    ),
  );
  return list;
}

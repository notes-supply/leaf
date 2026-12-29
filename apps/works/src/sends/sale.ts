import { CART_HOLDS, ITEM_INFO, LOADING } from "@sequoia-leaf/factory";
import { mentions, thing } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { whole } from "@sequoia-leaf/kit/say.ts";

import { itemRef, machineMention } from "../ui/refs.ts";
import { paid, type Sale } from "./prices.ts";
import { freeRoute } from "./road.ts";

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
        el("div", "k-s k-dim", { text: `${g.onLine ? "On your line · " : ""}${paid(g.each)} each` }),
      ),
    ),
  );
  return list;
}

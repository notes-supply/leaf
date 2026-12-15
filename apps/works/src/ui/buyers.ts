/** The receipt, the away letter and the cards all point to the same buyer. */
import {
  ALL_ITEMS,
  BELT,
  buyerFor,
  CART_HOLDS,
  costOf,
  type Goal,
  GOALS,
  type Item,
  ITEM_INFO,
  LOADING,
  MILLI,
  type Offer,
  RECIPE,
  wayTo,
  type Yard,
} from "@sequoia-leaf/factory";
import { link, mentions } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { coinsText, whole } from "@sequoia-leaf/kit/say.ts";

import { cartValue, paid } from "../sends/prices.ts";
import { freeRoute, townLink } from "../sends/road.ts";
import { pictureOf } from "./goal.ts";
import { button } from "./parts.ts";
import { itemRef, machineMention } from "./refs.ts";

export type Quote = Offer & {
  readonly dock: number;
  readonly length: number;
  readonly cart: ReturnType<typeof cartValue>;
};

export function quote(y: Yard, items: readonly Item[]): Quote | null {
  const offer = buyerFor(y, items);
  if (!offer) return null;
  const length = wayTo(y, offer.town);
  if (length === null) return null;
  return { ...offer, dock: costOf(y, LOADING), length, cart: cartValue(y, offer.town, offer.item) };
}

/** Try the finished goods before their ingredients. Never imply that a town wants the end product when it wants a part. */
export function afterGoal(y: Yard, goal: Goal): Quote | null {
  const info = GOALS[goal];
  if (info?.kind !== "commission" && info?.kind !== "project") return null;
  const goods = ALL_ITEMS.filter((k) => (info.want[k] ?? 0) > 0);
  return (
    quote(y, goods) ??
    quote(
      y,
      goods.flatMap((k) => RECIPE[k]?.from ?? []),
    )
  );
}

export function wants(q: Quote): string {
  const goods = ITEM_INFO[q.item]?.many ?? "";
  return `${q.name} wants ${goods} · ${paid(q.each * MILLI)} each`;
}

/** On the good's own card the name and picture are already above the offer. */
export function offerRows(q: Quote | null | undefined, send: (q: Quote) => void, shown?: Item): HTMLElement[] {
  if (!q) return [];
  const town = townLink(q.name, q.town, q.item);
  let title = null;
  if (q.item !== shown) {
    const good = el("span", "k-named", { text: ITEM_INFO[q.item]?.many ?? "" });
    link(good, itemRef(q.item));
    title = el("div", "k-row", {}, pictureOf(itemRef(q.item), 14), el("span", "", {}, "Sell ", good, " to ", town));
  }
  const price = paid(q.each * MILLI);
  const terms =
    q.left === null
      ? `${price} each for building, with no limit.`
      : q.left >= CART_HOLDS
        ? `${price} each for ${whole(q.left)} more.`
        : `${whole(q.left)} at ${price}, ${whole(CART_HOLDS - q.left)} at ${paid(q.cart.each)}.`;
  const place = `Use a loading dock or ${title ? "replace" : "swap"} a belt for ${q.dock ? `up to ${coinsText(q.dock)}` : "free"}.`;
  return [
    el(
      "div",
      "trade-quote k-col k-tight",
      {},
      title,
      el(
        "div",
        "k-row k-wrap",
        {},
        title ? null : town,
        el("span", title ? "k-grow" : "k-label k-grow", { text: `Cart of ${whole(CART_HOLDS)}${title ? " now" : ""}` }),
        el("b", "k-gold", { text: paid(q.cart.total) }),
      ),
      !title && q.left === null
        ? el(
            "div",
            "k-row k-wrap",
            {},
            el("span", "k-grow", { text: `${price} each` }),
            el("span", "k-label", { text: "Builds with · No limit" }),
          )
        : el("div", "", { text: q.left === null ? terms : `${terms} Bonus when the order fills.` }),
      freeRoute(q.length),
      el("div", "k-dim", {}, ...mentions(place, [machineMention(LOADING), machineMention(BELT)])),
      button("sm wide", [`Send to ${q.name}`], () => send(q)),
    ),
  ];
}

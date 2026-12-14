/** The receipt, the away letter and the cards all point to the same buyer. */
import {
  ALL_ITEMS,
  buyerFor,
  costOf,
  type Goal,
  GOALS,
  type Item,
  ITEM_INFO,
  LOADING,
  type Offer,
  RECIPE,
  type Yard,
} from "@sequoia-leaf/factory";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { coinsText, exact, whole } from "@sequoia-leaf/kit/say.ts";

import { pictureOf } from "./goal.ts";
import { button } from "./parts.ts";
import { itemRef } from "./refs.ts";

export type Quote = Offer & { readonly dock: number };

export function quote(y: Yard, items: readonly Item[]): Quote | null {
  const offer = buyerFor(y, items);
  return offer && { ...offer, dock: costOf(y, LOADING) };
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
  const price = q.each === 1 ? "1 Coin" : `${exact(q.each)} Coins`;
  return `${q.name} wants ${goods} · ${price} each`;
}

export function offerRows(q: Quote | null | undefined, send: (q: Quote) => void): HTMLElement[] {
  if (!q) return [];
  const price = q.each === 1 ? "1 Coin" : `${exact(q.each)} Coins`;
  const terms =
    q.left === null
      ? `${price} each for building. Twice the depot price, with no limit.`
      : `${price} each for up to ${whole(q.left)} more, plus a share when the order fills. Orders change. Unwanted goods pay half the depot price.`;
  return [
    el(
      "div",
      "k-col k-tight",
      {},
      el(
        "div",
        "k-row",
        {},
        pictureOf(itemRef(q.item), 14),
        el("b", "", { text: `${q.name} wants ${ITEM_INFO[q.item]?.many ?? ""}` }),
      ),
      el("div", "", { text: terms }),
      el("div", "k-dim", {
        text: `Replace a belt with a dock (up to ${coinsText(q.dock)}) or use a free dock. The whole line goes there.`,
      }),
      button("sm wide", [`Send to ${q.name}`], () => send(q)),
    ),
  ];
}

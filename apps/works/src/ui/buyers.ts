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

import { button } from "./parts.ts";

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
  const text =
    q.left === null
      ? "For building. Twice the depot price, with no limit."
      : `Up to ${whole(q.left)} more from you, plus a share when the order fills. Check the next order before sending more.`;
  return [
    el(
      "div",
      "k-say",
      {},
      el("b", "", { text: wants(q) }),
      text,
      el("div", "k-dim", {
        text: `Replace a belt with a loading dock for up to ${coinsText(q.dock)}, or use a free dock. Everything it takes goes there.`,
      }),
      button("sm wide", [`Send to ${q.name}`], () => send(q)),
    ),
  ];
}

import { FIRST_MARK, MORE_PER_MARK, whole } from "@sequoia-leaf/core";
import { PLACES } from "@sequoia-leaf/core/places.ts";
import { shopTrail } from "@sequoia-leaf/country/city/walk.ts";
import { el, pic } from "@sequoia-leaf/kit/dom.ts";

import { enamelSign } from "../art/signs.ts";
import { city } from "../city/state.ts";
import { type MarketView, SHOPS, shopsAt } from "./market.ts";

function address(shop: (typeof SHOPS)[number], town: number, found: MarketView["address"]) {
  const badge = pic(enamelSign({ town, shop: shop.shop }));
  const counter = found && PLACES[found[0]];
  const room = found && counter?.rooms[found[1]];
  return el(
    "div",
    "c-pair",
    {},
    el(
      "div",
      "k-row",
      {},
      badge,
      el(
        "div",
        "",
        {},
        el("strong", "k-read k-gold", {}, counter?.name ?? shop.sign),
        el("div", "k-s", {}, room ? room.title + " · " + room.person.name : "Help out to earn this depot sign."),
      ),
    ),
    counter
      ? el(
          "button",
          "k-btn sm wood",
          {
            type: "button",
            title: "Visit " + counter.name,
            onclick: () => {
              city.dismiss?.();
              city.route({ kind: "track", index: shopTrail(counter.id, town || undefined) });
            },
          },
          "Visit",
        )
      : null,
  );
}
export function marketRows(market: MarketView, marks: number, town: number): HTMLElement[] {
  const { at, visit } = market;
  if (at === "kites") return market.flight ? [market.flight.body] : [];
  const count = shopsAt(marks);
  const next = SHOPS[count];
  const shop = count > 0 ? SHOPS[at ?? 0] : undefined;
  const front = el(
    "div",
    "c-pair",
    {},
    el("strong", "k-gold", {}, shop?.name ?? "Market"),
    count > 1
      ? el("button", "k-btn sm wood", { type: "button", onclick: () => visit(((at ?? 0) + 1) % count) }, "Next shop")
      : null,
  );
  return [
    front,
    ...(shop ? [address(shop, town, market.address)] : []),
    el(
      "div",
      "c-pair k-s",
      {},
      el("span", "k-dim", {}, `Shops ${count} / ${SHOPS.length}`),
      next
        ? `${next.name} · ${whole(marks)} / ${whole(next.at)} ${next.at === 1 ? "mark" : "marks"}`
        : `${whole(marks)} marks`,
    ),
    el(
      "div",
      "k-s k-dim",
      {},
      `The first mark takes ${whole(FIRST_MARK)} goods. Each mark after that takes ${whole(MORE_PER_MARK)} more.`,
    ),
  ];
}

import { POST, POST_RUNS, whole } from "@sequoia-leaf/core";
import { PLACES } from "@sequoia-leaf/core/places.ts";
import { shopTrail } from "@sequoia-leaf/country/city/walk.ts";
import { el, pic } from "@sequoia-leaf/kit/dom.ts";

import { enamelSign } from "../art/signs.ts";
import { printStamp } from "../art/stamps.ts";
import { city } from "../city/state.ts";
import { type MarketView, SHOPS, shopsAt, stampInk } from "./market.ts";

function address(shop: (typeof SHOPS)[number], town: number) {
  const s = city.streets;
  const found = shop.where.find(([id]) => s?.shops.some((b) => b.use === id && (b.town ?? 0) === town && s.active(b)));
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
    counter && city.walk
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
  const { sent, towns, at, visit } = market;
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
  if (market.counter) return [front, market.counter.body];
  const page = el("div", "c-album");
  let collected = 0;
  for (const [i, destination] of towns.entries()) {
    const n = sent[i] ?? 0;
    const ink = stampInk(n);
    if (n > 0) collected++;
    const caption = el("figcaption", ink === "gold" ? "k-gold" : ink === "empty" ? "k-dim" : "", {}, destination.name);
    page.append(
      el(
        "figure",
        "",
        {
          "data-ink": ink,
          "aria-label": `${destination.name}, ${ink}, ${whole(n)} of ${whole(POST_RUNS)} letters`,
        },
        pic(printStamp(destination, ink)),
        caption,
      ),
    );
  }
  return [
    front,
    ...(shop ? [address(shop, town)] : []),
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
      `1 mark per letter. The first mark from goods takes ${whole(POST.firstMark)} goods. Each mark after that takes ${whole(POST.morePerMark)} more.`,
    ),
    el("div", "c-pair", {}, el("strong", "", {}, "Stamp book"), `${whole(collected)} / ${whole(towns.length)}`),
    page,
    el("div", "k-s", {}, `Send 1 letter from a town for its stamp. ${whole(POST_RUNS)} for gold.`),
  ];
}

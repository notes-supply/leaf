import { POST, POST_RUNS, whole } from "@sequoia-leaf/core";
import { el, pic } from "@sequoia-leaf/kit/dom.ts";

import { printStamp } from "../art/stamps.ts";
import { type MarketView, SHOPS, shopsAt, stampInk } from "./market.ts";

/** The book belongs to the rider. Shops belong to everybody who delivers here. */
export function marketRows(market: MarketView, marks: number): HTMLElement[] {
  const { sent, towns, at, plots, visit } = market;
  if (at === "kites") return market.flight ? [market.flight.body] : [];
  const count = shopsAt(marks, plots);
  const next = count < plots ? SHOPS[count] : undefined;
  const shop = count > 0 ? SHOPS[at ?? 0] : undefined;
  const front = el(
    "div",
    "c-pair",
    {},
    el("strong", "k-gold", {}, shop?.name ?? "Market square"),
    count > 1
      ? el("button", "k-btn sm wood", { type: "button", onclick: () => visit(((at ?? 0) + 1) % count) }, "Next shop")
      : null,
  );
  if (market.counter) return [front, market.counter.body];
  const page = el("div", "c-album");
  let collected = 0;
  for (const [i, town] of towns.entries()) {
    const n = sent[i] ?? 0;
    const ink = stampInk(n);
    if (n > 0) collected++;
    const caption = el("figcaption", ink === "gold" ? "k-gold" : ink === "empty" ? "k-dim" : "", {}, town.name);
    page.append(
      el(
        "figure",
        "",
        {
          "data-ink": ink,
          "aria-label": `${town.name}, ${ink}, ${whole(n)} of ${whole(POST_RUNS)} letters`,
        },
        pic(printStamp(town, ink)),
        caption,
      ),
    );
  }
  return [
    front,
    el(
      "div",
      "c-pair k-s",
      {},
      el("span", "k-dim", {}, `Shops ${count} / ${plots}`),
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
    ...(shop ? [el("q", "k-read c-passenger", {}, shop.words)] : []),
  ];
}

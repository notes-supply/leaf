import { POST, POST_PAY, POST_RUNS, whole } from "@sequoia-leaf/core";
import { choices } from "@sequoia-leaf/kit/choices.ts";
import { amount, el, pic } from "@sequoia-leaf/kit/dom.ts";

import { postArt } from "../art/post.ts";
import { enamelSign } from "../art/signs.ts";
import { silk } from "../art/silk.ts";
import { printStamp } from "../art/stamps.ts";
import { marketRows } from "./market-card.ts";
import { type MarketView, SHOPS, stampInk } from "./market.ts";
import { PASSENGERS, POST_NAME, postPassenger } from "./passengers.ts";
import { FESTIVAL, type PostCard } from "./post.ts";

export function postRows(
  post: PostCard,
  here: boolean,
  market: MarketView | undefined,
  order?: HTMLElement,
): HTMLElement[] {
  const { sent, marks, received, route, opened } = post;
  const tabs =
    market &&
    choices(
      [
        { id: "post", name: "Post" },
        { id: "market", name: "Market" },
        ...(post.kite ? [{ id: "kites", name: "Kites" }] : []),
        ...(market.help ? [{ id: "help", name: "Help out" }] : []),
      ],
      {
        kind: "tabs",
        name: "Town square",
        look: "sm",
        chosen: market.flight ? "kites" : market.counter ? "help" : market.at !== null ? "market" : "post",
        choose(id) {
          if (id === "post") market.visit(null);
          else if (id === "kites") market.visit("kites");
          else if (id === "help") market.help?.(true);
          else if (market.counter) market.help?.(false);
          else market.visit(Math.max(0, opened));
        },
      },
    );
  const heading = el(
    "div",
    "c-pair c-post-head",
    {},
    tabs?.el ?? el("strong", "k-gold", {}, POST_NAME),
    market?.help || market?.flight
      ? null
      : post.receipt > 0
        ? el("strong", "k-gold", { role: "status" }, `+${whole(post.receipt)} Coins`)
        : el("span", "k-s k-dim", {}, `Sent ${whole(sent)} / ${whole(POST_RUNS)}`),
  );
  const body = el("div", "c-post k-col", {}, heading);
  if (market?.at != null) {
    body.append(...marketRows(market, marks));
    return [body];
  }
  let words: string | undefined;
  if (route) {
    const passenger = postPassenger(route.run.from, route.run.n);
    if (!route.carrying && here) words = passenger.words;
    const letter = postArt().letters[route.box];
    const box = `${POST.boxes[route.box] ?? ""}\u00a0box`;
    const action = route.carrying && here ? `Tap the ${box} in the square.` : `${route.to} · ${box}`;
    const name = passenger.number === undefined ? PASSENGERS.name : `${PASSENGERS.name} No. ${whole(passenger.number)}`;
    body.append(
      el(
        "div",
        "c-envelope k-row",
        {},
        letter && pic(letter, 1.5),
        el(
          "div",
          "k-col",
          {},
          el("div", "c-pair", {}, el("b", "", {}, name), amount("coin", POST_PAY)),
          el("span", route.carrying && here ? "k-gold" : "k-read", {}, action),
        ),
      ),
    );
  }
  body.append(
    el(
      "div",
      "c-pair k-s",
      {},
      el("span", "k-dim", {}, `Arrivals ${whole(received)}`),
      el("span", "k-gold", {}, `Market Street · ${whole(marks)} ${marks === 1 ? "mark" : "marks"}`),
    ),
  );
  // A passenger speaks on arrival. Keep this line below the order so it never pushes
  // a different control under the finger that pressed Go to the square.
  const rows = order ? [body, order] : [body];
  // A member can see the next keeper from their yard. Give the square back to the boxes on a run.
  const newShop = SHOPS[opened];
  const nextDoor = newShop || route?.carrying ? null : post.opening;
  const door = newShop ?? nextDoor;
  if (door) {
    const shop = nextDoor?.shop ?? opened;
    const extra = FESTIVAL.find((f) => f.at === SHOPS[shop]?.at);
    rows.push(
      el(
        "div",
        "k-row c-opening",
        newShop ? { role: "status" } : {},
        pic(enamelSign({ town: post.place, shop })),
        el(
          "div",
          "k-col k-tight",
          {},
          el(
            "div",
            "k-row k-wrap",
            {},
            el("span", newShop ? "k-s k-gold" : "k-s k-dim", {}, newShop ? "New shop" : "Next shop"),
            el("strong", "k-gold k-read", {}, door.name),
            extra ? el("span", "k-s", {}, `+ ${extra.name.toLowerCase()}`) : null,
          ),
          nextDoor
            ? el(
                "span",
                "k-s",
                {},
                el("b", "k-pix", {}, whole(nextDoor.goods)),
                `\u00a0more ${nextDoor.goods === 1 ? "good" : "goods"} or `,
                el("b", "k-pix", {}, whole(nextDoor.letters)),
                nextDoor.letters === 1 ? "\u00a0letter" : "\u00a0letters",
              )
            : null,
        ),
      ),
    );
  } else if (!route?.carrying) {
    // A short street can still dress its square after the last shop opens.
    const next = FESTIVAL.find((f) => f.at > marks);
    if (next) rows.push(el("span", "k-s", {}, `${next.name} at ${whole(next.at)} ${next.at === 1 ? "mark" : "marks"}`));
  }
  const source = market?.stamp != null && market.towns[market.stamp];
  if (source && market?.stamp != null) {
    const ink = stampInk(market.sent[market.stamp] ?? 0);
    rows.push(
      el(
        "div",
        "k-row",
        { role: "status" },
        pic(printStamp(source, ink)),
        el(
          "div",
          "k-col k-tight",
          {},
          el("strong", "k-gold k-read", {}, ink === "gold" ? "New gold stamp" : "New stamp"),
          el(
            "span",
            "k-s",
            {},
            ink === "gold" ? `${whole(POST_RUNS)} letters from ${source.name}` : `1 letter from ${source.name}`,
          ),
        ),
      ),
    );
  } else if (words) rows.push(el("q", "k-read c-passenger", {}, words));
  if (!route?.carrying) {
    const { kite, nextKite } = post;
    const left = `${whole(nextKite)} more ${nextKite === 1 ? "mark" : "marks"}`;
    if (kite) {
      rows.push(
        el(
          "div",
          "k-row c-kite",
          post.newKite ? { role: "status" } : {},
          pic(silk(kite)),
          el(
            "div",
            "k-col k-tight",
            {},
            el(
              "strong",
              "k-read k-gold",
              {},
              `${post.newKite ? "New " + kite.cut.toLowerCase() : kite.cut} kite No. ${whole(kite.n)}`,
            ),
            el("span", "k-s", {}, `Next kite · ${left}`),
            !market ? el("span", "k-s k-dim", {}, "Fly it in the square for a postcard.") : null,
          ),
        ),
      );
    } else rows.push(el("span", "k-s k-dim", {}, `First kite · ${left}`));
  }
  return rows;
}

import { POST, POST_PAY, POST_RUNS, whole } from "@sequoia-leaf/core";
import { amount, el, pic } from "@sequoia-leaf/kit/dom.ts";

import { postArt } from "../art/post.ts";
import { enamelSign } from "../art/signs.ts";
import { printStamp } from "../art/stamps.ts";
import { marketRows } from "./market-card.ts";
import { type MarketView, SHOPS, stampInk } from "./market.ts";
import { FESTIVAL, type PostCard } from "./post.ts";

const LETTERS: Record<number, string> = {
  1: "I put the stamp on my shell. Is that all right?",
  2: "I need a receipt for the receipt.",
  3: "The tide took my return address.",
  4: "My pen pal writes in Catonese.",
  5: "Which way is sideways on a hill?",
  6: "The council wants a head count. Count me twice.",
  7: "Ring all 3 boxes and see who comes out.",
  8: "You can see me?",
  9: "I have a permit for both claws.",
};

export function postRows(
  post: PostCard,
  here: boolean,
  market: MarketView | undefined,
  order?: HTMLElement,
): HTMLElement[] {
  const { sent, marks, received, route, opened } = post;
  const heading = el(
    "div",
    "c-pair c-post-head",
    {},
    market
      ? el(
          "div",
          "k-row",
          {},
          el(
            "button",
            "k-btn sm wood",
            { type: "button", disabled: market.at === null, onclick: () => market.visit(null) },
            "Post",
          ),
          el(
            "button",
            "k-btn sm gold",
            {
              type: "button",
              disabled: market.at !== null && !market.counter,
              onclick: () => (market.counter ? market.help?.(false) : market.visit(Math.max(0, opened))),
            },
            "Market",
          ),
        )
      : el("strong", "k-gold", {}, `${POST.passenger} Post`),
    market?.help
      ? el(
          "button",
          "k-btn sm green",
          { type: "button", disabled: !!market.counter, onclick: () => market.help?.(true) },
          "Help out",
        )
      : post.receipt > 0
        ? el("strong", "k-gold", { role: "status" }, `+${whole(post.receipt)} Coins`)
        : el("span", "k-s k-dim", {}, `Sent ${whole(sent)} / ${whole(POST_RUNS)}`),
  );
  const next = FESTIVAL.find((f) => f.at > marks);
  const goal = el(
    "div",
    "c-pair k-s",
    {},
    el("span", "k-dim", {}, `Arrivals ${whole(received)}`),
    next
      ? el("span", "", {}, `${next.name} ${whole(marks)} / ${whole(next.at)}`)
      : el("span", "k-gold", {}, `Festival · ${whole(marks)} marks`),
  );
  const body = el("div", "c-post k-col", {}, heading);
  if (market?.at != null) {
    body.append(...marketRows(market, marks));
    return [body];
  }
  if (route) {
    const letter = postArt().letters[route.box];
    const box = `${POST.boxes[route.box] ?? ""}\u00a0box`;
    const action = route.carrying && here ? `Tap the ${box} in the square.` : `${route.to} · ${box}`;
    const name = `${POST.passenger} No. ${whole(route.passenger)}`;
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
  body.append(goal);
  // A passenger speaks on arrival. Keep this line below the order so it never pushes
  // a different control under the finger that pressed Go to the square.
  const rows = order ? [body, order] : [body];
  // A member can see the next keeper from their yard. Give the square back to the boxes on a run.
  const nextDoor = post.opening;
  const newShop = SHOPS[opened];
  if (newShop) {
    rows.push(
      el(
        "div",
        "k-row c-opening k-gold",
        { role: "status" },
        pic(enamelSign({ town: post.place, shop: opened })),
        `New · ${newShop.name}`,
      ),
    );
  } else if (nextDoor && !route?.carrying) {
    const { goods, letters, shop, name } = nextDoor;
    rows.push(
      el(
        "div",
        "k-row c-opening",
        {},
        pic(enamelSign({ town: post.place, shop })),
        el(
          "div",
          "k-col k-tight",
          {},
          el("strong", "k-gold k-read", {}, `Next · ${name}`),
          el(
            "span",
            "k-s",
            {},
            el("b", "k-pix", {}, whole(goods)),
            `\u00a0more ${goods === 1 ? "good" : "goods"} or `,
            el("b", "k-pix", {}, whole(letters)),
            letters === 1 ? "\u00a0letter" : "\u00a0letters",
          ),
        ),
      ),
    );
  }
  const words = route && !route.carrying && here && LETTERS[route.passenger];
  const source = market?.stamp != null && market.towns[market.stamp];
  if (source && market?.stamp != null) {
    const ink = stampInk(market.sent[market.stamp] ?? 0);
    rows.push(
      el(
        "div",
        "k-row k-gold",
        { role: "status" },
        pic(printStamp(source, ink)),
        `${source.name} ${ink === "gold" ? "gold stamp" : "stamp"}`,
      ),
    );
  } else if (words) rows.push(el("q", "k-read c-passenger", {}, words));
  return rows;
}

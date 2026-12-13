import { POST, POST_PAY, POST_RUNS, whole } from "@sequoia-leaf/core";
import { choices } from "@sequoia-leaf/kit/choices.ts";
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
  const tabs =
    market &&
    choices(
      [
        { id: "post", name: "Post" },
        { id: "market", name: "Market" },
        ...(market.help ? [{ id: "help", name: "Help out" }] : []),
      ],
      {
        kind: "tabs",
        name: "Town square",
        look: "sm",
        chosen: market.counter ? "help" : market.at !== null ? "market" : "post",
        choose(id) {
          if (id === "post") market.visit(null);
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
    tabs?.el ?? el("strong", "k-gold", {}, `${POST.passenger} Post`),
    market?.help
      ? null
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
      ? el("span", "", {}, `${next.name} · ${whole(marks)} / ${whole(next.at)} ${next.at === 1 ? "mark" : "marks"}`)
      : el("span", "k-gold", {}, `Market Street · ${whole(marks)} marks`),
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
  const newShop = SHOPS[opened];
  const nextDoor = newShop || route?.carrying ? null : post.opening;
  const door = newShop ?? nextDoor;
  if (door) {
    rows.push(
      el(
        "div",
        "k-row c-opening",
        newShop ? { role: "status" } : {},
        pic(enamelSign({ town: post.place, shop: nextDoor?.shop ?? opened })),
        el(
          "div",
          "k-col k-tight",
          {},
          el(
            "div",
            "k-row",
            {},
            el("span", newShop ? "k-s k-gold" : "k-s k-dim", {}, newShop ? "New shop" : "Next shop"),
            el("strong", "k-gold k-read", {}, door.name),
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
  }
  const words = route && !route.carrying && here && LETTERS[route.passenger];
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
  return rows;
}

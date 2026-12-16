/** The timetable behind a route offered beside Send, before there is a dock. */
import {
  CART_HOLDS,
  cartEvery,
  CARTS_FIRST,
  CARTS_WAIT,
  type Item,
  LOADING,
  roundTrip,
  TICK_MS,
} from "@sequoia-leaf/factory";
import { type Description, link } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { tilesText, timeText, whole } from "@sequoia-leaf/kit/say.ts";

import { townBuyers } from "../country/buyers.ts";
import { machineMention } from "../ui/refs.ts";

/** A route with carts already running is named by its permanent number, even after a dock moves. */
export const cartRef = (id: number) => `carts:${id}`;
export const roadRef = (length: number): string => `road:${length}`;

/** The timetable is a ceiling. A full cart at every departure is the best a route can do. */
export const fullRate = (r: { length: number; carts: number }) => CART_HOLDS / cartEvery(r.length, r.carts);
export const perSecond = (rate: number) => `${Math.round(rate * 10) / 10} items/s`;

export function cartSchedule(r: { length: number; carts: number }) {
  return [
    { label: "Cart schedule", value: `every ${timeText(cartEvery(r.length, r.carts))}` },
    { label: "With full carts", value: perSecond(fullRate(r)) },
  ];
}

export function townLink(name: string, town: number, item?: Item): HTMLButtonElement {
  return el("button", "k-named trade-town", { type: "button", text: name, onclick: () => townBuyers.open(town, item) });
}

export function freeRoute(length: number): HTMLElement {
  const road = el("span", "k-named", { text: "Free route" });
  link(road, roadRef(length));
  return el(
    "div",
    "k-row k-wrap",
    {},
    el("span", "k-grow", {}, road),
    el("span", "", {}, timeText(roundTrip(length)), el("span", "k-s k-dim", { text: " round trip" })),
  );
}

export function roadCard(id: string): Description | null {
  const length = Number(id);
  if (!Number.isSafeInteger(length) || length < 0) return null;
  return {
    name: "Cart route",
    glance: "A cart picks up what the loading dock holds, even if the cart is only partly full.",
    mentions: [machineMention(LOADING)],
    stats: [
      { label: "Road", value: tilesText(length) },
      { label: "There and back", value: timeText(roundTrip(length)) },
      { label: "Carts included", value: whole(CARTS_FIRST) },
      { label: "Cart capacity", value: whole(CART_HOLDS) },
      { label: "First cart leaves in", value: timeText((CARTS_WAIT * TICK_MS) / 1000) },
      ...cartSchedule({ length, carts: CARTS_FIRST }),
    ],
  };
}

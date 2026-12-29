import { CART_HOLDS, cartEvery } from "@sequoia-leaf/factory";
import { timeText } from "@sequoia-leaf/kit/say.ts";

/** A route with carts already running is named by its permanent number, even after a dock moves. */
export const cartRef = (id: number) => `carts:${id}`;

/** The timetable is a ceiling. A full cart at every departure is the best a route can do. */
export const fullRate = (r: { length: number; carts: number }) => CART_HOLDS / cartEvery(r.length, r.carts);
export const perSecond = (rate: number) => `${Math.round(rate * 10) / 10} items/s`;

export function cartSchedule(r: { length: number; carts: number }) {
  return [
    { label: "Cart schedule", value: `every ${timeText(cartEvery(r.length, r.carts))}` },
    { label: "With full carts", value: perSecond(fullRate(r)) },
  ];
}


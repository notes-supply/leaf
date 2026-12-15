/** The timetable behind a route offered beside Send, before there is a dock. */
import { CART_HOLDS, cartEvery, CARTS_FIRST, CARTS_WAIT, LOADING, roundTrip, TICK_MS } from "@sequoia-leaf/factory";
import type { Description } from "@sequoia-leaf/kit/card.ts";
import { tilesText, timeText, whole } from "@sequoia-leaf/kit/say.ts";

import { machineMention } from "../ui/refs.ts";

export const roadRef = (length: number): string => `road:${length}`;

export function roadCard(id: string): Description | null {
  const length = Number(id);
  if (!Number.isSafeInteger(length) || length < 0) return null;
  return {
    name: "Cart route",
    glance: "Carts take everything the loading dock receives.",
    mentions: [machineMention(LOADING)],
    stats: [
      { label: "Road", value: tilesText(length) },
      { label: "There and back", value: timeText(roundTrip(length)) },
      { label: "Carts included", value: whole(CARTS_FIRST) },
      { label: "A cart carries", value: whole(CART_HOLDS) },
      { label: "First cart leaves in", value: timeText((CARTS_WAIT * TICK_MS) / 1000) },
      { label: "Then one every", value: timeText(cartEvery(length, CARTS_FIRST)) },
    ],
  };
}

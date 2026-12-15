/** Follow a route already running. A road offered before Send has only a length. This one has real ends. */
import { CART_HOLDS, cartEvery, roundTrip, routeNamed, type Yard } from "@sequoia-leaf/factory";
import { type Description, thing } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { tilesText, timeText, whole } from "@sequoia-leaf/kit/say.ts";

import { tileRef } from "../ui/refs.ts";
import { dockPlace } from "./choice.ts";
import { townLink } from "./road.ts";

export function trip(home: Yard, id: number) {
  const r = routeNamed(home, id);
  if (!r || r.town === null) return null;
  return {
    town: r.town,
    name: home.towns.names[r.town] ?? "",
    load: r.load,
    where: dockPlace(home, r.load),
    carts: r.carts,
    length: r.length,
  };
}

export function cartCard(t: ReturnType<typeof trip>): Description | null {
  if (!t) return null;
  return {
    name: "Cart route",
    glance: "Carts leave with what the dock holds, even if the cart is not full.",
    trouble: [
      { body: thing(tileRef(t.load), { note: t.where }) },
      { body: el("div", "", {}, "To ", townLink(t.name, t.town)) },
    ],
    stats: [
      { label: "Trip cost", value: "Free" },
      { label: "Road", value: tilesText(t.length) },
      { label: "Carts", value: whole(t.carts) },
      { label: "A cart carries", value: whole(CART_HOLDS) },
      { label: "There and back", value: timeText(roundTrip(t.length)) },
      { label: "A cart leaves", value: `every ${timeText(cartEvery(t.length, t.carts))}` },
    ],
  };
}

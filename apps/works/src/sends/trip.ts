/** Follow a route already running. A road offered before Send has only a length. This one has real ends. */
import { CART_HOLDS, deckAt, roundTrip, type Route, routeNamed, type Yard, yardAt } from "@sequoia-leaf/factory";
import { type Description, thing } from "@sequoia-leaf/kit/card.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { tilesText, timeText, whole } from "@sequoia-leaf/kit/say.ts";

import { tileRef } from "../ui/refs.ts";
import { worldKnown } from "../world-known.ts";
import { nameWords } from "../yours.ts";
import { dockPlace } from "./choice.ts";
import { type DockEnd, endpoints, type Ends } from "./ends.ts";
import { cartSchedule, townLink } from "./road.ts";

export function endOf(y: Yard, tile: number, route: number | null, load: boolean): DockEnd {
  return { site: y.site, tile, route, load, yard: nameWords(y.site), where: dockPlace(y, tile) };
}

// The labels include a town's name and the ordinal of each outpost there. They can change
// on a new world read or a yard command. A cart moving along this road changes neither.
const addressed = new WeakMap<Route, { rev: number; world: typeof worldKnown.now; ends: Ends }>();

export function endsOf(home: Yard, r: Route): Ends | null {
  if (r.town !== null || deckAt(r.from) || deckAt(r.to)) return null;
  const known = addressed.get(r);
  if (known && known.rev === home.rev && known.world === worldKnown.now) return known.ends;
  const from = yardAt(home, r.from);
  const to = yardAt(home, r.to);
  if (!from || !to) return null;
  const ends = { from: endOf(from, r.load, r.id, true), to: endOf(to, r.drop, r.id, false) };
  addressed.set(r, { rev: home.rev, world: worldKnown.now, ends });
  return ends;
}

export function trip(home: Yard, id: number) {
  const r = routeNamed(home, id);
  if (!r) return null;
  if (r.town === null) {
    const ends = endsOf(home, r);
    return ends && { ends, carts: r.carts, length: r.length };
  }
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
    glance: t.ends
      ? "Carts can leave partly full. A backed-up cart dock slows pickups."
      : "Carts leave with what the dock holds, even if the cart is not full.",
    trouble: t.ends
      ? [{ body: endpoints(t.ends) }]
      : [
          { body: thing(tileRef(t.load), { note: t.where }) },
          { body: el("div", "", {}, "To ", townLink(t.name, t.town)) },
        ],
    stats: [
      { label: "Trip cost", value: "Free" },
      { label: "Road", value: tilesText(t.length) },
      { label: "Carts", value: whole(t.carts) },
      { label: "Cart capacity", value: whole(CART_HOLDS) },
      { label: "There and back", value: timeText(roundTrip(t.length)) },
      ...cartSchedule(t),
    ],
  };
}

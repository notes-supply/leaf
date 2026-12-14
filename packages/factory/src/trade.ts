/** A buyer a member can send a line to, and the one press that sets up its dock and route. */
import { build, priceAt, refusal, type Spent } from "./build.ts";
import { TOWN_BUILDS } from "./content/towns.ts";
import { push, WAITING } from "./kinds/rings.ts";
import { arrivalOf } from "./orders.ts";
import { sendToTown, townRefusal } from "./routes.ts";
import { BELT, type Item, LOADING, locked, MILLI, NONE } from "./tables.ts";
import { at } from "./tiles.ts";
import { townBuilds, wayTo } from "./towns.ts";
import type { Yard } from "./yard.ts";

export interface Buyer {
  readonly town: number;
  readonly item: Item;
  /** Null for a town building with this good forever. */
  readonly order: number | null;
}

export interface Offer extends Buyer {
  readonly name: string;
  readonly each: number;
  readonly left: number | null;
}

/** In the same order as give(): a gift still inside the member's share comes before a building sale. */
function offerAt(y: Yard, town: number, item: Item): Offer | null {
  const name = y.towns.names[town];
  if (!name || wayTo(y, town) === null) return null;
  const order = y.towns.orders[town];
  if (order && (order.want[item] ?? 0) > 0) {
    const given = y.gifts.find((g) => g.town === town && g.n === order.n)?.gave[item] ?? 0;
    const left = (order.cap[item] ?? 0) - given;
    if (left > 0) return { town, name, item, order: order.n, left, each: 1 };
  }
  if (!townBuilds(y, town, item)) return null;
  return { town, name, item, order: null, left: null, each: (arrivalOf(item, y.open.tier) * TOWN_BUILDS.pays) / MILLI };
}

/** A standing buyer first, then the shortest road. A previous order alone is never a reason to send. */
export function buyerFor(y: Yard, items: readonly Item[]): Offer | null {
  if (y.site !== null || locked(y.open, { build: LOADING })) return null;
  let best: Offer | null = null;
  let distance = Infinity;
  for (const item of items) {
    for (let town = 0; town < y.towns.names.length; town++) {
      const offer = offerAt(y, town, item);
      if (!offer) continue;
      const road = wayTo(y, town) ?? Infinity;
      if (best) {
        const sameKind = (best.order === null) === (offer.order === null);
        if (sameKind ? road >= distance : offer.order !== null) continue;
      }
      best = offer;
      distance = road;
    }
  }
  return best;
}

interface Dispatch extends Buyer {
  readonly x: number;
  readonly y: number;
}

/** Check the whole action before touching a belt or the purse. An unjoined dock needs no building. */
export function dispatchRefusal(y: Yard, a: Dispatch, coins: number): string | null {
  const i = at(y, a.x, a.y);
  const dock = y.kind[i] === LOADING;
  const why = townRefusal(y.home ?? y, y.site, i, a.town, !dock);
  if (why) return why;
  if (offerAt(y, a.town, a.item)?.order !== a.order) return "That offer has changed. Check the goods card";
  if (dock) return null;
  if (y.kind[i] !== BELT) return "Choose a belt or an unused loading dock";
  if (y.item[i] !== NONE && y.item[i] !== a.item) return "That belt carries another good";
  return refusal(y, LOADING, a.x, a.y, coins, 0, { dispatch: true });
}

export function dispatch(y: Yard, a: Dispatch & { readonly price: number }, coins: number): Spent {
  const why = dispatchRefusal(y, a, coins);
  if (why) return { ok: false, why };
  const i = at(y, a.x, a.y);
  const dock = y.kind[i] === LOADING;
  const cost = dock ? 0 : priceAt(y, LOADING, a.x, a.y);
  if (a.price !== cost) return { ok: false, why: "The cost of that dock has changed" };
  if (!dock) {
    const did = build(y, LOADING, a.x, a.y, 0, coins, { dispatch: true });
    if (!did.ok) return did;
  }
  const route = sendToTown(y, null, i, a.town);
  if (route) throw new Error("Checked town route no longer available");
  // A replaced belt keeps its load. Hand it to the new route just like the next thing off the line.
  const held = y.item[i] ?? NONE;
  if (held !== NONE) {
    const r = y.routes.at(-1);
    if (!r) throw new Error("No route after sending");
    push(r, WAITING, held);
    y.item[i] = NONE;
  }
  y.prog[i] = y.via[i] = 0;
  return { ok: true, cost };
}

/**
 * A cart dock (`routes.ts`, `docs/COUNTRY.md` 10): gives what its route's carts bring onto the belt
 * ahead, in the order the things came, and holds as many as a cart does; it takes nothing in.
 */
import type { KeptPiece } from "../cells.ts";
import type { Wire, Yard } from "../yard.ts";
import { kind } from "./kind.ts";
import type { Kit } from "./kit.ts";
import { aheadOf } from "./line.ts";
import { ARRIVED, CART_HOLDS, ringSize, routeAt, shift } from "./rings.ts";
import { as } from "./say.ts";

/** Hands on what has arrived, the first first: one a tick, or onto a belt as many as it has room for. */
function hands(k: Kit, y: Yard, i: number, wire: Wire): void {
  const route = routeAt(y, i, false);
  if (route === null) return;
  const h = y.holders;
  const r = k.holderOf(y, i);
  const to = k.ahead(y, i);
  const most = to >= 0 && k.carries(y.kind[to] ?? k.NONE) ? 8 : 1;
  for (let sent = 0; sent < most; sent++) {
    if (sent > 0 && !k.carrierRoom(y, to, wire)) break;
    if (h.out[r] === k.NONE && ringSize(route, ARRIVED) > 0) h.out[r] = shift(route, ARRIVED);
    if (h.out[r] === k.NONE || !k.sendOut(y, i, r, wire)) break;
  }
}

/** A kept cart dock: the thing it held ready to hand on, if it held one (what came by cart is the route's, kept with it). */
function onto(k: Kit, y: Yard, _i: number, r: number, o: KeptPiece): void {
  if (o.out !== undefined && k.isItem(o.out)) y.holders.out[r] = o.out;
}

/** Ready for the tile it faces: with a thing out, or come by cart. */
function ready(k: Kit, y: Yard, i: number, to: number): boolean {
  const route = routeAt(y, i, false);
  const r = k.holderOf(y, i);
  return k.nextOf(y, i) === to && (y.holders.out[r] !== k.NONE || (route !== null && ringSize(route, ARRIVED) > 0));
}

export const cartdock = kind({
  name: "cartdock",
  info: {
    name: "Cart dock",
    cost: 500,
    draw: 0,
    gives: 0,
    what: "Gives what its route's carts bring onto the belt ahead, in the order it came. Join it to a loading dock in another of your yards.",
  },
  holds: true,
  rules: {
    sides: () => 0,
    next: aheadOf,
    wants: () => false,
    hands,
    ready,
    onto,
    condition: (_k, y, i) => as(routeAt(y, i, false) === null ? "idle" : "carrying"),
    words: (_k, y, i) => {
      const r = routeAt(y, i, false);
      return {
        line:
          r === null
            ? "Not joined to a loading dock yet."
            : `Holds ${ringSize(r, ARRIVED)} of ${CART_HOLDS} come by cart.`,
      };
    },
  },
});

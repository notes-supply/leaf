/**
 * A route's rings, as its docks and its carts use them (`routes.ts` owns routes): each a ring of
 * `CART_HOLDS` things that a tick moves things through and makes nothing. A kind's module imports
 * this, as it imports `line.ts`: nothing of the rules.
 */
import type { Yard } from "../yard.ts";

/** How many things a cart holds, and a dock. */
export const CART_HOLDS = 200;
/** How many carts a route starts with, and the most it may have. */
export const CARTS_FIRST = 2;
export const CARTS_MOST = 60;
/**
 * The rings of a route by place: the loading dock's, cart `c`'s (`1 + c`), the cart dock's; and the
 * carts that carry a load, in the order they took it (`ORDER`, cart numbers), so loads are given on
 * in the order they were taken.
 */
export const WAITING = 0;
export const ARRIVED = CARTS_MOST + 1;
export const ORDER = CARTS_MOST + 2;
export const RINGS = CARTS_MOST + 3;

/**
 * A route: its loading dock by yard (a site, or null for the home) and tile; its far end, a cart dock
 * in another of the player's yards (`to`, `drop`) or a town's square (`town`); its length in road
 * tiles, when its carts began, how many, and its rings.
 */
export interface Route {
  /**
   * Its own name, given when it is joined (the player's `routesMade`) and never given again: what
   * anything outside the rules names it by. Its place among the routes moves when an earlier one ends,
   * and its docks' tiles when its home moves; its name does neither.
   */
  readonly id: number;
  readonly from: number | null;
  readonly load: number;
  readonly to: number | null;
  readonly drop: number;
  /** The town whose square the route ends at, by its place in the world's towns; null for one ending at a cart dock. A town's route has no `to` (null) and no `drop` (-1). */
  readonly town: number | null;
  readonly length: number;
  /** The tick its carts begin, or the tick its timetable was last set again on a new length (`relengthRoutes`). */
  readonly since: number;
  /** How far round its round cart 0 is at `since`, in ticks: 0 as joined; never negative. */
  readonly phase: number;
  carts: number;
  /** A set bit means this slot holds a load waiting at the far dock.
   * On the road, slot c always belongs to cart c. Absent on the original timetable. */
  queued?: Uint8Array;
  /** The rings, `CART_HOLDS` things each: waiting at the loading dock, each cart's load, arrived at the cart dock. */
  readonly rings: Uint8Array;
  /** Each ring's first place, and how many it holds. */
  readonly heads: Uint8Array;
  readonly sizes: Uint8Array;
}

/** How many things a ring of a route holds. */
export const ringSize = (r: Route, q: number): number => r.sizes[q] ?? 0;
/** Puts a thing at the end of a ring with room. */
export function push(r: Route, q: number, n: number): void {
  const size = r.sizes[q] ?? 0;
  r.rings[q * CART_HOLDS + (((r.heads[q] ?? 0) + size) % CART_HOLDS)] = n;
  r.sizes[q] = size + 1;
}
/** The first thing of a ring that holds any. */
export const first = (r: Route, q: number): number => r.rings[q * CART_HOLDS + (r.heads[q] ?? 0)] ?? 0;
/** Takes the first thing off a ring that holds any. */
export function shift(r: Route, q: number): number {
  const n = first(r, q);
  r.heads[q] = ((r.heads[q] ?? 0) + 1) % CART_HOLDS;
  r.sizes[q] = (r.sizes[q] ?? 1) - 1;
  return n;
}
/** The route a dock on tile `i` of a yard is an end of, as its loading dock (`load`) or its cart dock; or null. */
export function routeAt(y: Yard, i: number, load: boolean): Route | null {
  const { routes } = y;
  for (let k = 0; k < routes.length; k++) {
    const r = routes[k];
    if (r && (load ? r.from === y.site && r.load === i : r.to === y.site && r.drop === i)) return r;
  }
  return null;
}

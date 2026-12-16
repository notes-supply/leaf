/**
 * Routes and carts (`docs/COUNTRY.md` 10): a route joins a loading dock in one of a player's yards to a
 * cart dock in another, along the country's lanes and roads. Its length is the plan's road distance
 * between the two gates, worked out by Leaf once, when the route is made, and kept: the rules never
 * read the plan. A route starts with `CARTS_FIRST` carts; more cost Coins (`cartPrice`), up to
 * `CARTS_MOST`. Routes are the player's (`SHARED`), and their carts run on the home's clock with
 * everything else, while the player is away too.
 *
 * The carts keep a timetable, so where each is is a pure function of the route and the clock
 * (`cartAt`): a page works it out for any route whose two ends it knows, and Leaf tells pages no cart
 * one by one. A route's carts go round evenly spaced: each takes `oneWay` ticks each way at
 * `CART_PACE` tiles a second and stands `CART_STANDS` at each end (at the cart dock as its load comes
 * off, at the loading dock as its next goes on), so cart `c` of `n` leaves the loading dock every round
 * (`routeRound`) at the tick `since - phase + c × round / n` (`phase` 0 but on a road told anew:
 * `relengthRoutes`). Carts that would come closer together than a
 * stand wait in a line at the loading dock behind the one standing: the round is then a stand for each
 * cart, and more carts than make it so (`cartsMost`) would only wait. A route's carts begin
 * `CARTS_WAIT` after it is joined (`since`), the first coming back to the dock meanwhile, so the first
 * leaves with what the dock took in that time. Leaving empty, it takes what waits at the loading dock, up to `CART_HOLDS`
 * things, and wakes what waited to hand into the dock. A full cart cannot take another load.
 *
 * - **the far end full**: keep at most one load per cart. On a new route, or once the owner
 *   chooses to queue, mark a load as arrived when its cart pulls in. Unload the oldest arrived load
 *   into each gap the dock opens, in pickup order. Loads at the dock share the fleet's slots with
 *   loads in transit. On an older route, the cart takes its leftovers around again until it can unload.
 * - **no cart free**: the loading dock holds `CART_HOLDS` things, then takes no more from its belt,
 *   which backs up, until the next empty cart leaves and the belt hands on again (`roomAt`);
 * - **an end given up or taken up**: taking up either dock ends its route (`dropEnded`), and what was
 *   waiting, on the road and arrived is lost, as what rides a belt taken up is. An outpost is given up
 *   only once nothing but its house stands on it, so its docks, and their routes, have gone first.
 *
 * Every queue is a ring of `CART_HOLDS` things made with the route, so a tick moves things and makes
 * nothing; the order things came in is kept all the way.
 */
import { type CoinChange, PACES, whole } from "@sequoia-leaf/core";

import { fromBase64, toBase64 } from "./bytes.ts";
import { TICK_MS } from "./clock.ts";
import { priced } from "./did.ts";
import {
  ARRIVED,
  CART_HOLDS,
  CARTS_FIRST,
  CARTS_MOST,
  first,
  ORDER,
  push,
  RINGS,
  ringSize,
  type Route,
  shift,
  WAITING,
} from "./kinds/rings.ts";
import { betweenYards, ROUTES_EACH, yardAt, yardsOf } from "./outposts.ts";
import { REASON } from "./reasons.ts";
import { CARTDOCK, ITEM_COUNT, LOADING, MILLI, NONE } from "./tables.ts";
import { atTown, TOWN_ROUTES, wayBetween, wayTo } from "./towns.ts";
import { roomAt } from "./wire.ts";
import { holderOf, type Yard } from "./yard.ts";

export {
  ARRIVED,
  CART_HOLDS,
  CARTS_FIRST,
  CARTS_MOST,
  first,
  push,
  routeAt,
  type Route,
  shift,
  ringSize,
  WAITING,
} from "./kinds/rings.ts";

/** How fast a cart goes, in tiles a second (core's `PACES`, beside a figure's and the trap's). */
export const CART_PACE = PACES.cart;
/** What a cart costs past the first two, in Coins, and how much dearer each next is, in thousandths. */
export const CART_FIRST = 2_000;
export const CART_RISE = 1_050;
/**
 * Ticks a route's carts wait after it is joined before the first leaves: three minutes, so the first
 * leaves with a load (a grade III gatherer's 240) and arrives one way after that, at any distance.
 */
export const CARTS_WAIT = 1_800;
/**
 * Ticks a cart stands at each end of its way, five seconds: at the cart dock its load comes off, at
 * the loading dock its next load goes on. It takes its load as it leaves and gives as it arrives; the
 * stand is the time between, which a page shows.
 */
export const CART_STANDS = 50;
/** Ticks a second. */
const TICKS = 10;

/** A route named `id` between two docks (or a dock and a town), of a length, its carts beginning at `since`, holding nothing. */
export const routeOf = (
  ends: Pick<Route, "id" | "from" | "load" | "to" | "drop" | "length" | "since"> & {
    readonly town?: number | null;
    readonly phase?: number;
  },
): Route => ({
  ...ends,
  town: ends.town ?? null,
  phase: ends.phase ?? 0,
  carts: CARTS_FIRST,
  rings: new Uint8Array(RINGS * CART_HOLDS),
  heads: new Uint8Array(RINGS),
  sizes: new Uint8Array(RINGS),
});

/**
 * When a route's carts began on Leaf's clock (milliseconds): its start tick (`since`) as far from the
 * yard's own clock (`at`, Leaf's moment at its tick `tick`) as the ticks between them. The one rule
 * Leaf's list of routes and the page's own routes both use, so a cart is where Leaf says it is, though
 * the page's clock runs on ahead of a yard catching up.
 */
export const routeSince = (y: { readonly at: number; readonly tick: number }, since: number): number =>
  y.at + (since - y.tick) * TICK_MS;

/** Ticks a cart takes one way along a route. */
export const oneWay = (length: number): number => Math.max(1, Math.ceil((length * TICKS) / CART_PACE));

/** Ticks a cart takes there and back along a route of `length` road tiles, standing at each end. */
const there = (length: number): number => 2 * oneWay(length) + 2 * CART_STANDS;

/** Seconds a cart takes there and back along a route of `length` road tiles, its two stands with it. */
export const roundTrip = (length: number): number => there(length) / TICKS;

/**
 * Ticks a route's timetable takes to come round with `carts` carts: a cart's time there and back, or,
 * where its carts would come closer together than a stand, a stand for each, the rest of the round
 * waited in a line at the loading dock.
 */
export const routeRound = (length: number, carts: number): number => Math.max(there(length), carts * CART_STANDS);

/** Seconds between a route's carts leaving the loading dock, with `carts` of them: never less than a stand. */
export const cartEvery = (length: number, carts: number): number =>
  routeRound(length, carts) / Math.max(1, carts) / TICKS;

/** The most carts a route of a length may have: `CARTS_MOST`, or as many as leave a stand apart, where one more would only wait in line. */
export const cartsMost = (length: number): number => Math.min(CARTS_MOST, Math.ceil(there(length) / CART_STANDS));

/** Why a route of a length may have no more carts than `cartsMost`, in words. */
export const cartsMostWords = (length: number): string =>
  cartsMost(length) >= CARTS_MOST
    ? `A route has at most ${CARTS_MOST} carts`
    : `A route of ${whole(length)} tiles has at most ${cartsMost(length)} carts: one more would wait in line`;

/** A route's timetable: its length and carts, when they begin (`since`), and how far round cart 0 is then (`phase`, 0 where none is given). */
type Timetable = Pick<Route, "length" | "since" | "carts"> & { readonly phase?: number };

/** Where cart `c` of a route is in its round at a tick: 0 as it leaves the loading dock, `oneWay` as it reaches the cart dock. */
function phaseOf(r: Timetable, c: number, tick: number): number {
  const round = routeRound(r.length, r.carts);
  return (((tick - r.since + (r.phase ?? 0) - Math.floor((c * round) / r.carts)) % round) + round) % round;
}

/** Moves things from the front of one ring to the end of another, in order, as many as the other has room for. */
function pour(r: Route, from: number, to: number): void {
  while (ringSize(r, from) > 0 && ringSize(r, to) < CART_HOLDS) push(r, to, shift(r, from));
}

/** The carts of every route on the home's clock this tick: each leaving loads (`depart`), each arriving gives what it may (`arrive`). Given the home. */
export function moveCarts(home: Yard): void {
  const { routes, tick } = home;
  for (let k = 0; k < routes.length; k++) {
    const r = routes[k];
    // Before its carts begin (`CARTS_WAIT` after the join) none leaves or arrives, however short the route.
    if (!r || tick < r.since) continue;
    const way = oneWay(r.length);
    let loading = -1;
    for (let c = 0; c < r.carts; c++) {
      const phase = phaseOf(r, c, tick);
      if (phase === 0) {
        if (r.queued) loading = c;
        else depart(home, r, c);
      } else if (phase === way) {
        if (r.town !== null) atTown(home, r, c);
        else if (r.queued) {
          if (ringSize(r, 1 + c)) r.queued[c] = 1;
        } else arrive(r, c);
      }
    }
    if (r.queued) {
      unload(r, r.queued);
      // Departures are at least a stand apart. Use space freed at the dock this tick.
      if (loading >= 0) depart(home, r, loading);
    }
  }
}

/** Only cargo that actually reached the dock may use room that opened this tick.
 * A short load can leave room for the next one. Never pass an earlier load still on the road. */
function unload(r: Route, queued: Uint8Array): void {
  while (ringSize(r, ORDER) && ringSize(r, ARRIVED) < CART_HOLDS) {
    const c = first(r, ORDER);
    if (!queued[c]) break;
    pour(r, 1 + c, ARRIVED);
    if (ringSize(r, 1 + c)) break;
    queued[c] = 0;
    shift(r, ORDER);
  }
}

/** Only loads on the road are tied to a particular cart. Give a waiting load a free slot
 * without changing its place in line, so the next cart can leave as soon as there's room. */
function freeCart(r: Route, c: number, queued: Uint8Array): void {
  if (!queued[c] || ringSize(r, ORDER) >= r.carts) return;
  for (let other = 0; other < r.carts; other++) {
    if (ringSize(r, 1 + other)) continue;
    for (let k = 0; k < ringSize(r, ORDER); k++) {
      const i = ORDER * CART_HOLDS + (((r.heads[ORDER] ?? 0) + k) % CART_HOLDS);
      if (r.rings[i] !== c) continue;
      r.rings[i] = other;
      pour(r, 1 + c, 1 + other);
      queued[other] = 1;
      queued[c] = 0;
      return;
    }
  }
}

/**
 * Cart `c` leaves the loading dock: empty, it takes what waits there and goes after the loads aboard
 * already (`ORDER`); and the dock, with room again, wakes what waited to hand into it, as every taker
 * with room does (`roomAt`). A cart still carrying a load takes nothing more.
 */
function depart(home: Yard, r: Route, c: number): void {
  if (ringSize(r, WAITING) === 0) return;
  if (r.queued) freeCart(r, c, r.queued);
  if (ringSize(r, 1 + c) > 0) return;
  pour(r, WAITING, 1 + c);
  push(r, ORDER, c);
  const y = yardAt(home, r.from);
  if (y?.wire) roomAt(y, r.load, y.wire.waiting);
}

/** Cart `c` reaches the cart dock: it gives on all it has room for if its load was taken first of those aboard, else nothing. */
function arrive(r: Route, c: number): void {
  if (ringSize(r, ORDER) === 0 || first(r, ORDER) !== c) return;
  pour(r, 1 + c, ARRIVED);
  if (ringSize(r, 1 + c) === 0) shift(r, ORDER);
}

/**
 * Where a cart is (`cartAt`): how far along the road from the loading dock, 0 to 1; whether it is on its
 * way back (empty) or out (loaded); how far through a stand at either end it is, 0 to 1 (at the cart
 * dock, `along` 1, its load coming off; at the loading dock, `along` 0, its next going on), or null on
 * the road or in the line; and how many carts stand or wait ahead of it in the line at the loading
 * dock (0 for the one standing, and on the road).
 */
export interface CartPlace {
  readonly along: number;
  readonly back: boolean;
  readonly stand: number | null;
  readonly behind: number;
}

/**
 * Where cart `c` of a route is at a tick (`CartPlace`). Before its carts begin (`since`, `CARTS_WAIT`
 * after the join) none moves (`moveCarts`): each is where it is as they begin.
 */
export function cartAt(r: Timetable, c: number, tick: number): CartPlace {
  const way = oneWay(r.length);
  const round = routeRound(r.length, r.carts);
  const phase = phaseOf(r, c, Math.max(tick, r.since));
  if (phase < way) return { along: phase / way, back: false, stand: null, behind: 0 };
  if (phase < way + CART_STANDS) return { along: 1, back: false, stand: (phase - way) / CART_STANDS, behind: 0 };
  if (phase < 2 * way + CART_STANDS)
    return { along: 1 - (phase - way - CART_STANDS) / way, back: true, stand: null, behind: 0 };
  // At the loading dock: in the line, a stand for each cart ahead, until its own stand.
  const standing = round - CART_STANDS;
  if (phase < standing)
    return { along: 0, back: true, stand: null, behind: Math.ceil((standing - phase) / CART_STANDS) };
  return { along: 0, back: true, stand: (phase - standing) / CART_STANDS, behind: 0 };
}

/**
 * Where cart `c` of a route is at a moment of Leaf's clock (`nowMs`), for a route as a site's mark
 * says it (`since`: the moment of Leaf's clock its carts began, in milliseconds): `cartAt`, the tick
 * worked out here, so that no page works it out itself. Between two ticks, between their places.
 */
export const cartAtTime = (
  r: { readonly length: number; readonly carts: number; readonly since: number },
  c: number,
  nowMs: number,
): CartPlace => cartAt({ length: r.length, carts: r.carts, since: 0 }, c, (nowMs - r.since) / TICK_MS);

/** What the next cart of a route costs, in Coins (the third the first, `CART_FIRST`); none past `CARTS_MOST`. */
export const cartPrice = (carts: number): number | null =>
  carts >= CARTS_MOST
    ? null
    : Math.round((CART_FIRST * (CART_RISE / 1000) ** Math.max(0, carts - CARTS_FIRST)) / 10) * 10;

/** What a route's next cart costs, in Coins: none at the most a route of its length may have (`cartsMost`). */
export const nextCart = (r: Pick<Route, "length" | "carts">): number | null =>
  r.carts >= cartsMost(r.length) ? null : cartPrice(r.carts);

/** A single order costs exactly what the carts cost separately, rounding each price before adding it. */
export function cartTotal(r: Pick<Route, "length" | "carts">, count: number): number | null {
  if (!Number.isInteger(count) || count < 1 || r.carts + count > cartsMost(r.length)) return null;
  let total = 0;
  for (let i = 0; i < count; i++) {
    const price = cartPrice(r.carts + i);
    if (price === null) return null;
    total += price;
  }
  return total;
}

/** How many of the player's routes run to towns. */
const toTowns = (home: Yard): number => home.routes.length - betweenYards(home);

/** Whether a dock of a kind stands, as its own tile, on tile `i` of the player's yard of `site`. */
function docked(home: Yard, site: number | null, i: number, k: number): boolean {
  const y = yardAt(home, site);
  return y !== null && y.kind[i] === k && (y.part[i] ?? 0) === 0;
}

/** A route's two docks: the loading dock in the yard of `from` (an outpost's site; null the home), on tile `load`, and the cart dock in the yard of `to`, on `drop`. */
export interface Ends {
  readonly from: number | null;
  readonly load: number;
  readonly to: number | null;
  readonly drop: number;
}

/**
 * Why two docks may not be joined (`Ends`): two ends in one yard, as many routes between the player's
 * yards as they may have (`ROUTES_EACH` for each outpost they hold, counted across all their yards),
 * either dock not standing there now (taken up, or never built), or either on a route already; null
 * if they may.
 */
function docksRefusal(home: Yard, { from, load, to, drop }: Ends): string | null {
  if (from === to) return "A route joins two of your yards";
  if (betweenYards(home) >= ROUTES_EACH * home.outposts.length)
    return `You may have ${ROUTES_EACH} routes for each outpost you hold`;
  if (!docked(home, from, load, LOADING)) return "There is no loading dock there";
  if (!docked(home, to, drop, CARTDOCK)) return "There is no cart dock there";
  if (home.routes.some((r) => (r.from === from && r.load === load) || (r.to === to && r.drop === drop)))
    return "That dock has a route already";
  return null;
}

/** Why the player may not join two docks (`docksRefusal`), or no road Leaf told of joins their two yards (`wayBetween`); null if they may. */
export function joinRefusal(home: Yard, ends: Ends): string | null {
  return (
    docksRefusal(home, ends) ?? (wayBetween(home, ends.from, ends.to) === null ? "No road joins those two yards" : null)
  );
}

/**
 * Joins two docks (`Ends`) by a route as long as the road Leaf told of between their yards
 * (`wayBetween`), its carts beginning `CARTS_WAIT` from now: refused, saying why (`joinRefusal`). The
 * command `join` does it, naming both docks, so a page that shows the cart dock it joins is refused if
 * either dock has changed since.
 */
export function joinYards(home: Yard, ends: Ends): string | null {
  const why = joinRefusal(home, ends);
  const length = wayBetween(home, ends.from, ends.to);
  if (why !== null || length === null) return why ?? "No road joins those two yards";
  return joinDocks(home, ends, length);
}

/**
 * Joins a loading dock to a cart dock (`Ends`) by a route of `length` road tiles, its carts beginning
 * `CARTS_WAIT` from now: refused, saying why (`docksRefusal`). `joinYards` gives it the length Leaf
 * told; a test may give any.
 */
export function joinDocks(home: Yard, ends: Ends, length: number): string | null {
  const why = docksRefusal(home, ends);
  if (why !== null) return why;
  const { from, load, to, drop } = ends;
  // Its own name, never given again (`Route.id`).
  const id = home.routesMade;
  home.routesMade = id + 1;
  home.routes = [
    ...home.routes,
    {
      ...routeOf({ id, from, load, to, drop, length: Math.max(1, Math.round(length)), since: home.tick + CARTS_WAIT }),
      queued: new Uint8Array(CARTS_MOST),
    },
  ];
  home.rev++;
  return null;
}

/**
 * Why the loading dock in the yard of `from`, on tile `load`, may not send to town `town`: a dock of
 * an outpost (only the home's send to towns), as many routes to towns as the player may have, no
 * loading dock standing there, one with a route already, or no road Leaf told of to the town; null if
 * it may.
 */
export function townRefusal(
  home: Yard,
  from: number | null,
  load: number,
  town: number,
  building = false,
): string | null {
  if (from !== null) return "Only your home's loading docks send to towns";
  if (toTowns(home) >= TOWN_ROUTES) return `You may have ${TOWN_ROUTES} routes to towns`;
  if (!building && !docked(home, from, load, LOADING)) return "There is no loading dock there";
  if (home.routes.some((r) => r.from === from && r.load === load)) return "That dock has a route already";
  return wayTo(home, town) === null ? "No road joins your home to that town" : null;
}

/**
 * Joins the loading dock in the yard of `from`, on tile `load`, to town `town`'s square by a route as
 * long as the road Leaf told of (`wayTo`), its carts beginning `CARTS_WAIT` from now: refused, saying
 * why (`townRefusal`).
 */
export function sendToTown(home: Yard, from: number | null, load: number, town: number): string | null {
  const why = townRefusal(home, from, load, town);
  const length = wayTo(home, town);
  if (why !== null || length === null) return why ?? "No road joins your home to that town";
  const id = home.routesMade;
  home.routesMade = id + 1;
  const since = home.tick + CARTS_WAIT;
  home.routes = [
    ...home.routes,
    routeOf({ id, from, load, to: null, drop: -1, town, length: Math.max(1, Math.round(length)), since }),
  ];
  home.rev++;
  return null;
}

/**
 * Where a route loads: its loading dock's yard (an outpost's site; null for the home) and its tile
 * there. A place, not a name: a home that moves takes its docks with it to other tiles, so anything
 * that holds a route across a change names it by its own name (`Route.id`, `routeNamed`).
 */
export interface Dock {
  readonly site: number | null;
  readonly tile: number;
}
/** Where a route loads (`Dock`). */
export const dockOf = (r: Pick<Route, "from" | "load">): Dock => ({ site: r.from, tile: r.load });
/** The route of a name (`Route.id`): none where it has ended, or never was. */
export const routeNamed = (home: Yard, id: number): Route | undefined => home.routes.find((r) => r.id === id);

/** Keep the owner's old timetable until requested. Loads already in motion join at their next arrival. */
export function queueAtDock(home: Yard, id: number): string | null {
  const r = routeNamed(home, id);
  if (!r || r.town !== null) return "There is no such route between your yards";
  if (!r.queued) {
    r.queued = new Uint8Array(CARTS_MOST);
    home.rev++;
  }
  return null;
}

/** Check the whole order against the route and purse before touching the till or adding a cart. */
function cartOrder(home: Yard, route: number, coins: number, count: number, asked?: number) {
  const r = routeNamed(home, route);
  if (r === undefined) return "That route has ended";
  const price = cartTotal(r, count);
  if (price === null) return cartsMostWords(r.length);
  if (asked !== undefined && asked !== price) return `The price is now ${whole(price)} Coins`;
  return coins < price ? `Not enough Coins: ${whole(price - coins)} short` : { route: r, price };
}

/** Why the route cannot take the order at the price shown, or null if it can. */
export function cartRefusal(home: Yard, route: number, coins: number, asked?: number, count = 1): string | null {
  const order = cartOrder(home, route, coins, count, asked);
  return typeof order === "string" ? order : null;
}

/** Buy all the carts in one go at the quoted total, or leave the yard and its Coins alone. */
export function buyCart(
  home: Yard,
  route: number,
  coins: number,
  asked: number,
  count = 1,
): { readonly ok: true; readonly coins: CoinChange[] } | { readonly ok: false; readonly why: string } {
  const order = cartOrder(home, route, coins + Math.floor(home.till / MILLI), count, asked);
  if (typeof order === "string") return { ok: false, why: order };
  const paid = priced(home, order.price, count === 1 ? REASON.cart : REASON.carts);
  order.route.carts += count;
  home.rev++;
  return { ok: true, coins: paid };
}

/** Why a loading dock (in the yard of `from`, on tile `load`) may send nowhere now: as many routes as the player may have, no loading dock standing there, or one with a route already; null if it may. */
export function loadRefusal(home: Yard, from: number | null, load: number): string | null {
  if (betweenYards(home) >= ROUTES_EACH * home.outposts.length)
    return `You may have ${ROUTES_EACH} routes for each outpost you hold`;
  if (!docked(home, from, load, LOADING)) return "There is no loading dock there";
  return home.routes.some((r) => r.from === from && r.load === load) ? "That dock has a route already" : null;
}

/** All cart docks in reading order. A joined dock belongs to just one route. */
export function cartDocks(y: Yard): number[] {
  const tiles: number[] = [];
  for (let i = 0; i < y.kind.length; i++) if (y.kind[i] === CARTDOCK && y.part[i] === 0) tiles.push(i);
  return tiles;
}

/** Change only the landing in the same yard. A swap must name both routes. The first arrived
 * item may already be in the dock's hand, ahead of the rest of the route's arrived queue. */
export function changeDrop(home: Yard, id: number, drop: number, swap: number | null): string | null {
  const r = routeNamed(home, id);
  if (!r || r.town !== null) return "There is no such route between your yards";
  const y = yardAt(home, r.to);
  if (!y || !docked(home, r.to, drop, CARTDOCK)) return "There is no cart dock there";
  if (r.drop === drop) return "That route already arrives here";
  const other = home.routes.find((q) => q.to === r.to && q.drop === drop);
  if ((other?.id ?? null) !== swap) return "The route at that cart dock has changed";
  const out = y.holders.out;
  const a = holderOf(y, r.drop);
  const b = holderOf(y, drop);
  [out[a], out[b]] = [out[b] ?? NONE, out[a] ?? NONE];
  home.routes = home.routes.map((q) => (q === r ? { ...q, drop } : q === other ? { ...q, drop: r.drop } : q));
  home.rev++;
  return null;
}

/** A yard a loading dock may send to and its cart docks, or why none are free. */
export interface Send {
  readonly site: number | null;
  readonly docks: readonly number[];
  readonly why: string | null;
}

/**
 * Where the loading dock in the yard of `from`, on tile `load`, may send: why it may send nowhere, if
 * so (`loadRefusal`), and every other yard of the player's, home first, with its cart docks or why none is free. A route's length is the plan's, which Leaf works out.
 */
export function sendsFrom(
  home: Yard,
  from: number | null,
  load: number,
): { readonly why: string | null; readonly yards: Send[] } {
  const yards = yardsOf(home)
    .filter((y) => y.site !== from)
    .map((y): Send => {
      const docks = cartDocks(y);
      const why =
        docks.length === 0
          ? "Build a cart dock there first"
          : docks.some((i) => !home.routes.some((r) => r.to === y.site && r.drop === i))
            ? null
            : "Every cart dock there has a route already";
      return { site: y.site, docks, why };
    });
  return { why: loadRefusal(home, from, load), yards };
}

/**
 * Each route between two of the player's yards takes the length Leaf now tells of the road between
 * them (`wayBetween`) as the home moves. A route Leaf tells nothing of, and a
 * route to a town, keeps the length it was joined at. Before a route's carts begin (`since`) only its
 * length changes. After, its timetable is set again from the tick it is told at (`since` that tick,
 * `phase` where cart 0 is then, both never negative, so a save always holds them) so that each cart is
 * as far round its new round as it was round its old (its place scaled by the new over the old, rounded down), with
 * its load aboard and its place in the order loads are given in (`ORDER`): nothing is lost, and
 * nothing is given out of order. A cart the new round puts past the cart dock without arriving keeps
 * its load and gives it at its next arrival, the carts behind it waiting for it as ever; one put back
 * before the loading dock takes nothing more while it carries a load.
 */
export function relengthRoutes(home: Yard): void {
  for (let k = 0; k < home.routes.length; k++) {
    const r = home.routes[k];
    const told = r === undefined || r.town !== null ? null : wayBetween(home, r.from, r.to);
    if (r === undefined || told === null || told === r.length) continue;
    const length = Math.max(1, Math.round(told));
    // The same route, its rings and so what it carries kept: only its length and timetable change.
    if (home.tick < r.since) home.routes[k] = { ...r, length };
    else {
      const phase = Math.floor(
        (phaseOf(r, 0, home.tick) * routeRound(length, r.carts)) / routeRound(r.length, r.carts),
      );
      home.routes[k] = { ...r, length, since: home.tick, phase };
    }
    home.rev++;
  }
}

/** Lets go of every route a dock of which no longer stands (taken up): what it carried is lost. After a command, never in a tick. */
export function endedRoutes(home: Yard): void {
  if (home.routes.every((r) => standing(home, r))) return;
  home.routes = home.routes.filter((r) => standing(home, r));
}

/** Whether both ends of a route stand: its loading dock, and its cart dock (a town always stands). */
const standing = (home: Yard, r: Route): boolean =>
  docked(home, r.from, r.load, LOADING) && (r.town !== null || docked(home, r.to, r.drop, CARTDOCK));

/**
 * A record of the player's routes as kept, each with its name and what waits, rides and has arrived,
 * by ring, in order, and how many they have ever joined (`routesMade`, so a name is never given twice,
 * kept though every route has ended): nothing for a player who never joined one.
 */
export function keptRoutes(y: Yard): { routes?: Record<string, unknown>[]; routesMade?: number } {
  if (y.routes.length === 0 && y.routesMade === 0) return {};
  return {
    routesMade: y.routesMade,
    routes: y.routes.map((r) => {
      const queues: Record<string, string> = {};
      for (let q = 0; q < RINGS; q++) {
        const items = Array.from(
          { length: ringSize(r, q) },
          (_, k) => r.rings[q * CART_HOLDS + (((r.heads[q] ?? 0) + k) % CART_HOLDS)] ?? 0,
        );
        if (items.length > 0) queues[String(q)] = toBase64(Uint8Array.from(items));
      }
      const { id, from, load, to, drop, town, length, since, phase, carts } = r;
      const end = town === null ? { to, drop } : { town };
      const queued: number[] = [];
      if (r.queued) for (let c = 0; c < carts; c++) if (r.queued[c]) queued.push(c);
      // A timetable never set again keeps no phase (0).
      return {
        id,
        from,
        load,
        ...end,
        length,
        since,
        ...(phase === 0 ? {} : { phase }),
        carts,
        queues,
        ...(r.queued ? { queued } : {}),
      };
    }),
  };
}

/** A whole number from 0 to `most`, or null. */
const upTo = (v: unknown, most: number): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= most ? v : null;
/** A yard's site as kept: null for the home, a whole number for an outpost; undefined for anything else. */
const keptSite = (v: unknown): number | null | undefined => (v === null ? null : (upTo(v, 0xffffffff) ?? undefined));
/** A field of something read off JSON. */
const field = (v: unknown, k: string): unknown => (typeof v === "object" && v !== null ? Reflect.get(v, k) : undefined);

/** A route as kept, read back holding nothing yet, named `id` where it keeps no name (version 22's, by its place): null for one that is not a route. */
function routeRead(k: unknown, place: number): Route | null {
  const town = upTo(field(k, "town"), 0xffffffff);
  const [from, to] = [keptSite(field(k, "from")), town === null ? keptSite(field(k, "to")) : null];
  const [load, kept, length, since] = ["load", "drop", "length", "since"].map((f) => upTo(field(k, f), 1e12));
  const drop = town === null ? kept : -1;
  const phase = field(k, "phase") === undefined ? 0 : upTo(field(k, "phase"), 1e12);
  if (from === undefined || to === undefined || load == null || drop == null || length == null) return null;
  if (since == null || phase == null) return null;
  const r = routeOf({ id: upTo(field(k, "id"), 1e9) ?? place, from, load, to, drop, town, length, since, phase });
  r.carts = Math.min(CARTS_MOST, Math.max(CARTS_FIRST, upTo(field(k, "carts"), CARTS_MOST) ?? CARTS_FIRST));
  return r;
}

/** Puts back what each ring of a route held, in order, as kept: things this Leaf knows, no more than a ring holds; then the order of its loads. */
function queuesOnto(r: Route, queues: unknown): void {
  for (let q = 0; q < ORDER; q++) {
    const text = field(queues, String(q));
    const items = typeof text === "string" ? (fromBase64(text) ?? new Uint8Array()) : new Uint8Array();
    for (const n of items.subarray(0, CART_HOLDS)) if (n < ITEM_COUNT) push(r, q, n);
  }
  orderOnto(r, field(queues, String(ORDER)));
}

/**
 * Puts back the order the carts took their loads in, as kept: each cart once, and only one carrying
 * a load; then any cart carrying a load the order left out, by its number, so every load is given on.
 */
function orderOnto(r: Route, kept: unknown): void {
  const carts = typeof kept === "string" ? (fromBase64(kept) ?? new Uint8Array()) : new Uint8Array();
  const placed = new Set<number>();
  const put = (c: number): void => {
    if (c >= r.carts || placed.has(c) || ringSize(r, 1 + c) === 0) return;
    placed.add(c);
    push(r, ORDER, c);
  };
  for (const c of carts) put(c);
  for (let c = 0; c < r.carts; c++) put(c);
}

/**
 * Puts back the routes as kept on a home whose yards stand: each of real yards, carts and things; any
 * other let go, and any whose docks no longer stand. How many the player has ever joined (`made`) is
 * kept, and never less than any name read can be (version 22 kept no names: each its place).
 */
export function routesOnto(home: Yard, kept: unknown, made: unknown): void {
  home.routes = (Array.isArray(kept) ? kept : []).flatMap((k: unknown, place): Route[] => {
    const r = routeRead(k, place);
    if (r === null) return [];
    queuesOnto(r, field(k, "queues"));
    const queued = field(k, "queued");
    if (r.town === null && Array.isArray(queued)) {
      r.queued = new Uint8Array(CARTS_MOST);
      for (const id of queued) {
        const c = upTo(id, r.carts - 1);
        if (c !== null && ringSize(r, 1 + c)) r.queued[c] = 1;
      }
    }
    return [r];
  });
  home.routesMade = Math.max(upTo(made, 1e9) ?? 0, ...home.routes.map((r) => r.id + 1), home.routes.length);
  endedRoutes(home);
}

/** Mixes the player's routes into a check: nothing for none. */
export function mixRoutes(y: Yard, mix: (v: number) => void): void {
  if (y.routesMade > 0) mix(-7 - y.routesMade);
  for (let k = 0; k < y.routes.length; k++) {
    const r = y.routes[k];
    if (!r) continue;
    mix(-6);
    mix(r.id);
    mix(r.from ?? -1);
    mix(r.load);
    mix(r.to ?? -1);
    mix(r.drop);
    mix(r.town ?? -1);
    mix(r.length);
    mix(r.since);
    if (r.phase !== 0) mix(-8 - r.phase);
    mix(r.carts);
    if (r.queued) {
      mix(-9);
      for (let c = 0; c < r.carts; c++) mix(r.queued[c] ?? 0);
    }
    for (let q = 0; q < RINGS; q++) {
      mix(ringSize(r, q));
      for (let n = 0; n < ringSize(r, q); n++)
        mix(r.rings[q * CART_HOLDS + (((r.heads[q] ?? 0) + n) % CART_HOLDS)] ?? 0);
    }
  }
}

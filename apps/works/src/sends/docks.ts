/**
 * A dock's route as its card says it (`route-card.ts`), read from the yard you build in: the far yard's
 * or town's name, the road, the carts and what is where, and the next cart's price against your Coins; for a cart
 * dock with none, your other yards with a loading dock free to send here; for a cart dock, what stops it
 * handing on (`stopOf`); and whether the dock stands at an outpost. Carts are bought together at
 * the total its card showed, by the rules' command (a changed price is refused). And the towns a loading
 * dock can send to, nearest first, with what each wants (`sendsOf`: what the map marks while one is picked), and your
 * other yards it can be joined to, each at the cart dock a route would join there or why not (`joinsOf`).
 */
import {
  ahead,
  ALL_ITEMS,
  ARRIVED,
  at,
  carried,
  carries,
  CARTDOCK,
  cartDocks,
  cartPrice,
  cartsMost,
  cartTotal,
  deckAt,
  holderOf,
  isItem,
  type Item,
  ITEM_INFO,
  itemName,
  LOADING,
  NONE,
  pieceOf,
  ringSize,
  roundTrip,
  type Route,
  routeAt,
  routeNamed,
  sendsFrom,
  takes,
  TICK_MS,
  toward,
  townRefusal,
  WAITING,
  wants,
  wayBetween,
  wayTo,
  type Yard,
  yardAt,
  yardsOf,
} from "@sequoia-leaf/factory";

import type { PickTown, PickYard } from "../country/pick.ts";
import { feeds } from "../kinds/carrier.ts";
import type { DockView, RouteView, Stop } from "../kinds/route-card.ts";
import { S } from "../state.ts";
import { feed } from "../ui/notes.ts";
import { worldKnown, yourSite } from "../world-known.ts";
import { coins, doNow } from "../yard.ts";
import { nameWords } from "../yours.ts";
import { freight, selling } from "./cargo.ts";
import { dockChoice, dockPlace } from "./choice.ts";
import { cartSales } from "./prices.ts";
import { endOf, endsOf } from "./trip.ts";

/** A waiting load still takes up space in the fleet, but it is no longer on the road. */
function loads(r: Route) {
  let onRoad = 0;
  let queued = 0;
  for (let c = 0; c < r.carts; c++) {
    if (r.queued?.[c]) queued += ringSize(r, 1 + c);
    else onRoad += ringSize(r, 1 + c);
  }
  return { onRoad, queued: r.queued ? queued : null };
}

/** Cart dock hands pass one item per tick directly, or as many as the line can carry.
 * The limit describes the first tile, even if a bottleneck farther down the line stops it. */
function exitLimit(y: Yard, drop: number): number {
  const to = ahead(y, drop);
  if (!takes(y, to, drop)) return 0;
  return carries(y.kind[to] ?? NONE) ? carried(y.grade[to] ?? 0) / 60 : 1000 / TICK_MS;
}

/** A town's order as it stands for you, as the map reads it from Leaf (`country/wired.ts` sets it once the world is open). */
export const townOrderHooks: { yours: (town: number) => NonNullable<RouteView["order"]> | null } = {
  yours: () => null,
};

/** What town `town`'s order wants, any mix ("pipes, pots or lanterns"); none with no order. */
export function wantsOf(town: number): string | null {
  const order = S.home.towns.orders[town] ?? null;
  if (order === null) return null;
  const names = ALL_ITEMS.filter((k) => (order.want[k] ?? 0) > 0).map((k) => ITEM_INFO[k]?.many ?? itemName(k));
  return names.length <= 1 ? (names[0] ?? null) : `${names.slice(0, -1).join(", ")} or ${names.at(-1) ?? ""}`;
}

/** A list as a sentence says it: "a, b and c"; none for none. */
const listed = (names: readonly string[]): string | null =>
  names.length <= 1 ? (names[0] ?? null) : `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;

/** What town `town` builds with, as many of each ("hull sections and steel hulls"); none where Leaf told none. */
export const buildsOf = (town: number): string | null =>
  listed((S.home.towns.builds?.[town] ?? []).map((k) => ITEM_INFO[k]?.many ?? itemName(k)));

/** What town `town`'s order wants, each good once, in the rules' order; none with no order. */
function wantedOf(town: number): Item[] {
  const want = S.home.towns.orders[town]?.want;
  return want === undefined ? [] : ALL_ITEMS.filter((k) => (want[k] ?? 0) > 0);
}

/** Before joining, the dock holds nothing. Look only at the four outlets pointing into it.
 * The dock takes from every side, including the side it faces. */
function atMouth(home: Yard, dock: number): Item[] {
  const line: Item[] = [];
  for (let side = 0; side < 4; side++) {
    const from = toward(home.land, dock, side);
    const item = home.item[from] ?? NONE;
    if (isItem(item) && feeds(home, from, dock, true)) line.push(item);
  }
  return line;
}

/** The towns a cart from your home can reach, nearest first, and why the dock on tile (`x`, `y`) of the yard you build in may send to none (`sends/offering.ts`). */
export function sendsOf(x: number, y: number): { towns: PickTown[]; refused: string | null } {
  const home = S.home;
  const towns = home.towns.names.flatMap((name, town): PickTown[] => {
    const length = wayTo(home, town);
    if (length === null) return [];
    // The picker can outlive an order. Read the current goods whenever the card is drawn.
    return [
      {
        town,
        name,
        length,
        get wants() {
          return wantedOf(town);
        },
        get sales() {
          return cartSales(S.home, town, atMouth(S.home, at(S.home, x, y)), wantedOf(town));
        },
      },
    ];
  });
  towns.sort((a, b) => a.length - b.length);
  const first = towns[0];
  const why = first === undefined ? null : townRefusal(home, S.world.site, at(S.world, x, y), first.town);
  return { towns, refused: why === null ? null : `${why}.` };
}

/**
 * Your other yards the loading dock on tile (`x`, `y`) of the yard you build in can be joined to, nearest by road first
 * (the rules' `sendsFrom`: each with its cart docks, or why none), and why the dock may be joined to
 * none (too many routes, no dock, one joined already). A yard whose site the page does not know yet is left out.
 */
export function joinsOf(x: number, y: number): { yards: PickYard[]; refused: string | null } {
  const [home, from] = [S.home, S.world.site];
  const { why, yards } = sendsFrom(home, from, at(S.world, x, y));
  const out = yards.flatMap((s): PickYard[] => {
    const where = yourSite(s.site);
    if (where === undefined) return [];
    const length = wayBetween(home, from, s.site);
    return [{ site: s.site, where, name: nameWords(s.site), length, docks: s.docks, why: s.why }];
  });
  out.sort((a, b) => (a.length ?? Infinity) - (b.length ?? Infinity));
  return { yards: out, refused: why === null ? null : `${why}.` };
}

// A search for a free loading dock can cross the whole yard. Only a yard command can build,
// move, remove or join one. Outpost commands also advance the home revision.
const available = new WeakMap<Yard, { rev: number; world: typeof worldKnown.now; ends: ReturnType<typeof endOf>[] }>();

function freeSenders(y: Yard) {
  const { home } = S;
  const was = available.get(y);
  if (was && was.rev === home.rev && was.world === worldKnown.now) return was.ends;
  const ends = yardsOf(home).flatMap((o) => {
    if (o.site === y.site || ((deckAt(y.site) || deckAt(o.site)) && o.site !== null && y.site !== null)) return [];
    for (let i = o.kind.indexOf(LOADING); i >= 0; i = o.kind.indexOf(LOADING, i + 1))
      if (!o.part[i] && !routeAt(o, i, true)) return [endOf(o, i, null, true)];
    return [];
  });
  available.set(y, { rev: home.rev, world: worldKnown.now, ends });
  return ends;
}

/**
 * What stops the cart dock on tile `i` handing on (`Stop`): the thing in its hand, which the rules keep
 * there while the tile ahead will not take it (`kinds/cartdock.ts`): nothing stands ahead, the piece
 * there takes nothing from the dock's side (`takes`), or it does not take that thing (`wants`: an
 * outpost's house takes only what its clearing asks for). None while it hands on.
 */
function stopOf(w: Yard, i: number): Stop | null {
  const thing = w.holders.out[holderOf(w, i)] ?? NONE;
  if (thing === NONE) return null;
  const to = ahead(w, i);
  const kind = to < 0 ? NONE : (w.kind[pieceOf(w, to)] ?? NONE);
  if (kind === NONE) return { thing, ahead: NONE, side: false };
  if (!takes(w, to, i)) return { thing, ahead: kind, side: true };
  return wants(w, to, thing) ? null : { thing, ahead: kind, side: false };
}

/** Keep an exact quantity while the card is up. A growing till never adds carts to a quote. */
export function chooseCarts(route: number, howMany: number | "max"): void {
  const r = routeNamed(S.home, route);
  if (!r) return;
  const room = cartsMost(r.length) - r.carts;
  let count = 0;
  if (howMany === "max") {
    let left = coins();
    while (count < room) {
      const price = cartPrice(r.carts + count);
      if (price === null || price > left) break;
      left -= price;
      count++;
    }
  } else count = Math.min(howMany, room);
  S.cartOrder = { route, carts: r.carts, count: Math.max(1, count) };
}

/** The dock on tile (`x`, `y`) of the yard you build in, a loading dock (`load`) or a cart dock, as its card says it. */
export function dockView(x: number, y: number, load: boolean): DockView {
  const w = S.world;
  const i = at(w, x, y);
  const r = routeAt(w, i, load);
  const outpost = w.site !== null;
  const onDeck = !!deckAt(w.site);
  if (r === null) {
    const loading = load || S.visiting ? [] : freeSenders(w);
    const decks =
      !outpost && load
        ? S.home.outposts.flatMap((o) => {
            const d = deckAt(o.site);
            return d ? [{ site: d.site, name: d.name }] : [];
          })
        : [];
    return {
      ...(!load ? { landing: dockPlace(w, i) } : {}),
      joined: null,
      loading,
      yards: S.home.outposts.length > decks.length,
      ...(decks.length ? { decks } : {}),
      ...(onDeck ? { onDeck } : {}),
      outpost,
    };
  }
  const ends = S.visiting ? null : endsOf(S.home, r);
  const to = r.town === null ? yardAt(S.home, r.to) : null;
  const choice = S.cartOrder?.route === r.id && S.cartOrder.carts === r.carts ? S.cartOrder : null;
  const count = Math.min(choice?.count ?? 1, cartsMost(r.length) - r.carts);
  const price = cartTotal(r, count);
  const funds = coins();
  return {
    outpost,
    ...(onDeck ? { onDeck } : {}),
    joined: {
      ...(deckAt(r.from) || deckAt(r.to) ? { hoist: true } : {}),
      route: r.id,
      ...(ends ? { ends } : {}),
      ...(to && !ends ? { landing: dockPlace(to, r.drop) } : {}),
      far:
        r.town !== null
          ? (S.home.towns.names[r.town] ?? "a town")
          : ends
            ? (load ? ends.to : ends.from).yard
            : nameWords(load ? r.to : r.from),
      town:
        r.town === null
          ? null
          : {
              id: r.town,
              wants: wantedOf(r.town),
              selling: selling(S.home, r.town, freight(r, S.home.tick)),
            },
      ...(r.town === null ? {} : { order: townOrderHooks.yours(r.town) }),
      length: r.length,
      carts: r.carts,
      round: roundTrip(r.length),
      begins: Math.max(0, Math.ceil(((r.since - S.home.tick) * TICK_MS) / 1000)),
      waiting: ringSize(r, WAITING),
      ...loads(r),
      exit: to ? exitLimit(to, r.drop) : null,
      queueReceipt: S.dockQueueReceipt === r.id,
      arrived: ringSize(r, ARRIVED),
      count,
      price,
      bought: choice?.bought ?? 0,
      canBuy: funds >= (cartPrice(r.carts) ?? Infinity),
      short: price !== null && price > funds,
      stops: load ? null : stopOf(w, i),
    },
  };
}

/**
 * What the card of the dock on tile (`x`, `y`) of the yard you build in shows of its route, as one
 * string: part of the key a pinned card is kept by (`cardKey`), since a route's carts and loads are
 * read through the card's hands and not its print. Only affordability changes the card as the till grows.
 */
export function dockSays(x: number, y: number, load: boolean): string {
  const w = S.world;
  const k = w.kind[at(w, x, y)];
  if (k !== (load ? LOADING : CARTDOCK)) return "";
  const d = dockView(x, y, load);
  return JSON.stringify(d.joined ?? d);
}

/** One command at the quoted total, even for Max. Keep the card open on the new timetable. */
export function buyCartHere(route: number, count: number, price: number, say: (words: string) => void): void {
  const did = doNow({ do: "cart", route, count, price });
  if ("refused" in did) {
    say(`${did.why}.`);
    return;
  }
  // Leave the receipt under the finger until a new quantity is chosen.
  const r = routeNamed(S.home, route);
  S.cartOrder = r ? { route, carts: r.carts, count: 0, bought: count } : null;
  feed(`Bought ${count} ${count === 1 ? "cart" : "carts"}.`, "gold");
}

export function queueHere(route: number, say: (words: string) => void): void {
  const did = doNow({ do: "queueAtDock", route });
  if ("refused" in did) return say(`${did.why}.`);
  S.dockQueueReceipt = route;
  feed("Loads will wait at the cart dock when they arrive.");
}

/** A free landing, or an explicit exchange with the route already using it. */
export function chooseDock(
  y: Yard,
  docks: readonly number[],
  current: Route | null,
  send: (i: number, swap: number | null) => void,
): void {
  const origin = y.site === null ? "depot" : "house";
  dockChoice(
    "Choose a cart dock",
    `${nameWords(y.site)} · Tiles from the ${origin}`,
    docks.map((i) => {
      const other = routeAt(y, i, false);
      const where = dockPlace(y, i);
      if (other && current === other) return { label: `${where} · Current dock`, choose: null };
      if (other && !current) return { label: `${where} · From ${nameWords(other.from)}`, choose: null };
      return {
        label: other ? `Swap with ${nameWords(other.from)} · ${where}` : where,
        choose: () => send(i, other?.id ?? null),
      };
    }),
  );
}

export function changeDock(route: number, say: (words: string) => void): void {
  const r = routeNamed(S.home, route);
  if (!r || r.town !== null) return;
  const y = yardAt(S.home, r.to);
  if (!y) return;
  const docks = cartDocks(y);
  if (docks.length < 2) return say(`Build another cart dock at ${nameWords(y.site)} first.`);
  chooseDock(y, docks, r, (tile, swap) => {
    const drop = { x: tile % y.land.w, y: Math.floor(tile / y.land.w) };
    const did = doNow({ do: "changeDock", route, drop, swap });
    if ("refused" in did) say(`${did.why}.`);
    else feed(swap === null ? "The carts now go to the new dock." : "The routes swapped cart docks.");
  });
}

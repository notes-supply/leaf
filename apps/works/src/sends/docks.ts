/**
 * A dock's route as its card says it (`route-card.ts`), read from the yard you build in: the far yard's
 * or town's name, the road, the carts and what is where, and the next cart's price against your Coins; for a cart
 * dock with none, your other yards with a loading dock free to send here; for a cart dock, what stops it
 * handing on (`stopOf`); and whether the dock stands at an outpost. And another cart bought at
 * the price its card showed, by the rules' command (one at a price moved since is refused). And the towns a loading
 * dock can send to, nearest first, with what each wants (`sendsOf`: what the map marks while one is picked), and your
 * other yards it can be joined to, each at the cart dock a route would join there or why not (`joinsOf`).
 */
import {
  ahead,
  ALL_ITEMS,
  ARRIVED,
  at,
  CART_HOLDS,
  CARTDOCK,
  holderOf,
  type Item,
  ITEM_INFO,
  itemName,
  LOADING,
  nextCart,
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
  townAsks,
  townBuilds,
  townRefusal,
  WAITING,
  wants,
  wayBetween,
  wayTo,
  type Yard,
  yardsOf,
} from "@sequoia-leaf/factory";

import type { PickTown, PickYard } from "../country/pick.ts";
import type { DockView, Stop } from "../kinds/route-card.ts";
import { S } from "../state.ts";
import { feed } from "../ui/notes.ts";
import { yourSite } from "../world-known.ts";
import { coins, doNow } from "../yard.ts";
import { nameWords } from "../yours.ts";

/** How many things ride a route's carts now. */
const onRoad = (r: Route): number => {
  let n = 0;
  for (let c = 0; c < r.carts; c++) n += ringSize(r, 1 + c);
  return n;
};

/** What town `town`'s order wants, as many of each ("pipes, pots and lanterns"); none with no order. */
export function wantsOf(town: number): string | null {
  const order = S.home.towns.orders[town] ?? null;
  if (order === null) return null;
  const names = ALL_ITEMS.filter((k) => (order.want[k] ?? 0) > 0).map((k) => ITEM_INFO[k]?.many ?? itemName(k));
  return names.length <= 1 ? (names[0] ?? null) : `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;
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

/** The towns a cart from your home can reach, nearest first, and why the dock on tile (`x`, `y`) of the yard you build in may send to none (`sends/offering.ts`). */
export function sendsOf(x: number, y: number): { towns: PickTown[]; refused: string | null } {
  const home = S.home;
  const towns = home.towns.names.flatMap((name, town): PickTown[] => {
    const length = wayTo(home, town);
    return length === null
      ? []
      : [{ town, name, length, wants: wantedOf(town), words: wantsOf(town), builds: buildsOf(town) }];
  });
  towns.sort((a, b) => a.length - b.length);
  const first = towns[0];
  const why = first === undefined ? null : townRefusal(home, S.world.site, at(S.world, x, y), first.town);
  return { towns, refused: why === null ? null : `${why}.` };
}

/**
 * Your other yards the loading dock on tile (`x`, `y`) of the yard you build in can be joined to, nearest by road first
 * (the rules' `sendsFrom`: each at its first cart dock free of a route, or why none), and why the dock may be joined to
 * none (too many routes, no dock, one joined already). A yard whose site the page does not know yet is left out.
 */
export function joinsOf(x: number, y: number): { yards: PickYard[]; refused: string | null } {
  const [home, from] = [S.home, S.world.site];
  const { why, yards } = sendsFrom(home, from, at(S.world, x, y));
  const out = yards.flatMap((s): PickYard[] => {
    const where = yourSite(s.site);
    const there = s.site === null ? home : home.outposts.find((o) => o.site === s.site);
    if (where === undefined || there === undefined) return [];
    const drop = s.drop === null ? null : { x: s.drop % there.land.w, y: Math.floor(s.drop / there.land.w) };
    const length = wayBetween(home, from, s.site);
    return [{ site: s.site, where, name: nameWords(s.site), length, drop, why: s.why }];
  });
  out.sort((a, b) => (a.length ?? Infinity) - (b.length ?? Infinity));
  return { yards: out, refused: why === null ? null : `${why}.` };
}

/** The goods waiting for or riding a town's route that its town is not asking for nor builds with, as many of each ("stone and planks"); none where there are none. */
function halfWords(r: Route): string | null {
  const town = r.town;
  if (town === null) return null;
  const seen = new Set<number>();
  for (let q = 0; q <= r.carts; q++)
    for (let n = 0; n < ringSize(r, q); n++) {
      const k = r.rings[q * CART_HOLDS + (((r.heads[q] ?? 0) + n) % CART_HOLDS)] ?? NONE;
      if (!townAsks(S.home, town, k) && !townBuilds(S.home, town, k)) seen.add(k);
    }
  const names = [...seen].map((k) => ITEM_INFO[k]?.many ?? "something");
  return names.length <= 1 ? (names[0] ?? null) : `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;
}

/** Whether a yard has a loading dock standing with no route. */
const freeLoading = (y: Yard): boolean =>
  Array.from(y.kind.keys()).some(
    (i) => y.kind[i] === LOADING && (y.part[i] ?? 0) === 0 && routeAt(y, i, true) === null,
  );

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

/** The dock on tile (`x`, `y`) of the yard you build in, a loading dock (`load`) or a cart dock, as its card says it. */
export function dockView(x: number, y: number, load: boolean): DockView {
  const w = S.world;
  const i = at(w, x, y);
  const r = routeAt(w, i, load);
  const outpost = w.site !== null;
  if (r === null) {
    const loading = load ? [] : yardsOf(S.home).filter((o) => o.site !== w.site && freeLoading(o));
    return { joined: null, loading: loading.map((o) => nameWords(o.site)), yards: S.home.outposts.length > 0, outpost };
  }
  const price = nextCart(r);
  return {
    outpost,
    joined: {
      route: r.id,
      far: r.town !== null ? (S.home.towns.names[r.town] ?? "a town") : nameWords(load ? r.to : r.from),
      town: r.town !== null,
      ...(r.town === null ? {} : { wants: wantsOf(r.town), half: halfWords(r) }),
      length: r.length,
      carts: r.carts,
      round: roundTrip(r.length),
      begins: Math.max(0, Math.ceil(((r.since - S.home.tick) * TICK_MS) / 1000)),
      waiting: ringSize(r, WAITING),
      onRoad: onRoad(r),
      arrived: ringSize(r, ARRIVED),
      price,
      short: price === null ? 0 : Math.max(0, price - coins()),
      stops: load ? null : stopOf(w, i),
    },
  };
}

/**
 * What the card of the dock on tile (`x`, `y`) of the yard you build in shows of its route, as one
 * string: part of the key a pinned card is kept by (`cardKey`), since a route's carts and loads are
 * read through the card's hands and not its print. Whether Coins are short, not by how many: the till
 * grows every tick. Nothing for a tile with no dock.
 */
export function dockSays(x: number, y: number, load: boolean): string {
  const w = S.world;
  const k = w.kind[at(w, x, y)];
  if (k !== (load ? LOADING : CARTDOCK)) return "";
  const d = dockView(x, y, load);
  return JSON.stringify(d.joined === null ? d : { ...d.joined, short: d.joined.short > 0 });
}

/** Buys the route named `route` (its own name, `Route.id`) another cart at `price`, the price its card showed, by the rules' command: said in the feed (the dock's card stays up, its numbers new); else the rules' words (`say`). */
export function buyCartHere(route: number, price: number, say: (words: string) => void): void {
  const did = doNow({ do: "cart", route, price });
  if ("refused" in did) {
    say(`${did.why}.`);
    return;
  }
  const carts = routeNamed(S.home, route)?.carts ?? 0;
  feed(`Another cart is on the road: ${carts} on this route.`, "gold");
}

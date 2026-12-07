/**
 * Routes between a player's yards (`docs/COUNTRY.md` 10, the Works' `routes.ts`): joining a loading
 * dock in one yard to a cart dock in another, the route's length worked out once on the sites' thread
 * from the plan's lanes and roads between the two sites' gates (`routeLength`), and buying a route
 * another cart at the price the page showed. Each is the Works' rules' (`joinDocks`, `buyCart`) on the
 * yard as read, kept in its one transaction over the `rev` it was read at, a cart's Coins weighed
 * against the balance the transaction reads and keyed as a command's are; after it the yard's watchers
 * are told it changed, and the marks follow. And where a loading dock may send (`sendsOf`): each of
 * the player's other yards at the cart dock a route would join there (`sendsFrom`, the rules'), with
 * the road's length the plan's and a cart's time there and back, read from the yard as kept and changing
 * nothing; asked by a page as a dock's card opens, per player and on demand.
 */
import type { PlayerId } from "@sequoia-leaf/core";
import {
  at,
  buyCart,
  CART_HOLDS,
  cartPrice,
  CARTS_MOST,
  type Dock,
  dockOf,
  joinDocks,
  roundTrip,
  routeNamed,
  sendsFrom,
  type Yard,
  yardAt,
} from "@sequoia-leaf/factory";
import { Effect, Option } from "effect";

import type { Changed } from "../play/change.ts";
import type { Playing } from "../play/service.ts";
import { Lost } from "../play/write.ts";
import {
  type Coming,
  type Now,
  type Read,
  type Refusal,
  refused,
  retried,
  type Shut,
  throughNow,
  toKeep,
  type Unreadable,
  yardOf,
} from "./home-keeping.ts";
import { entriesOf, type Keeping, purseOf } from "./outpost-keeping.ts";
import type { Sites } from "./sites.ts";

/** Why a route is not joined, or a cart not bought, as a page shows it. */
export type RouteRefusal = {
  readonly is: "refused";
  readonly code: "no_home" | "same_yard" | "no_such_yard" | "no_way" | "not_joined" | "no_such_route" | "not_bought";
  readonly message: string;
};
export type Joining =
  | Shut
  | Coming
  | Unreadable
  | RouteRefusal
  | {
      readonly is: "joined";
      readonly route: number;
      readonly dock: Dock;
      readonly length: number;
      readonly rev: number;
    };
export type Buying =
  Shut | Unreadable | RouteRefusal | { readonly is: "bought"; readonly carts: number; readonly rev: number };

/** Why something may not be, as a page shows it. */
interface Said {
  readonly code: string;
  readonly message: string;
}
/** A yard a loading dock may send to: its site (null: the home), its town, the cart dock a route would join, the road's length and a cart's time there and back; or why it cannot be. */
export interface SendTo {
  readonly site: number | null;
  readonly town: number;
  readonly drop: { readonly x: number; readonly y: number } | null;
  readonly length: number | null;
  readonly round: number | null;
  readonly refused: Said | null;
}
export type Sending =
  | Shut
  | Coming
  | Unreadable
  | RouteRefusal
  | {
      readonly is: "sends";
      readonly carries: number;
      readonly refused: Said | null;
      readonly yards: readonly SendTo[];
    };

/** A route's two docks as a page names them: each yard by its site (null for the home), each dock by its tile there. */
export interface Ends {
  readonly from: number | null;
  readonly load: { readonly x: number; readonly y: number };
  readonly to: number | null;
  readonly drop: { readonly x: number; readonly y: number };
}

const no = (code: RouteRefusal["code"], message: string): RouteRefusal => ({ is: "refused", code, message });

/** The docks' tiles in the yards named, or none for a yard the player has not. */
const tilesOf = (yard: Yard, ends: Ends) => {
  const [a, b] = [yardAt(yard, ends.from), yardAt(yard, ends.to)];
  if (a === null || b === null) return null;
  return { from: ends.from, load: at(a, ends.load.x, ends.load.y), to: ends.to, drop: at(b, ends.drop.x, ends.drop.y) };
};

/** A join's checks that need no catching up, on the yard as kept: a home, two yards of the player's, the docks standing and free (catching up stands no dock and joins no route). */
const joinable = (cx: Keeping, player: PlayerId, ends: Ends) => (kept: Read) =>
  Effect.gen(function* (): Effect.fn.Return<RouteRefusal | null> {
    const home = yield* cx.deps.claims.homeOf(player);
    if (kept.yard === null || Option.isNone(home)) return no("no_home", "Take a home before a route");
    if (ends.from === ends.to) return no("same_yard", "A route joins two of your yards");
    const tiles = tilesOf(kept.yard, ends);
    if (tiles === null) return no("no_such_yard", "You have no yard there");
    // On the copy as kept, thrown away after: the length is the plan's, asked once the yard is now.
    const why = joinDocks(kept.yard, tiles, 1);
    return why === null ? null : no("not_joined", why);
  });

/** Joins two docks by a route, tried once through `throughNow`. */
const joinOnce = (cx: Keeping, playing: Playing, ends: Ends) =>
  throughNow(cx.deps, playing, "route", joinable(cx, playing.playerId, ends), joinNow(cx, playing, ends));

/** A join on the yard brought to now: checked again, its length the plan's, kept. */
const joinNow = (cx: Keeping, playing: Playing, ends: Ends) => (now: Now) =>
  Effect.gen(function* (): Effect.fn.Return<Changed<Joining>, Lost> {
    const home = yield* cx.deps.claims.homeOf(playing.playerId);
    if (now.yard === null || Option.isNone(home)) return { answer: no("no_home", "Take a home before a route") };
    if (ends.from === ends.to) return { answer: no("same_yard", "A route joins two of your yards") };
    const joined = tilesOf(now.yard, ends);
    if (joined === null) return { answer: no("no_such_yard", "You have no yard there") };
    const site = (s: number | null): number => s ?? home.value.site;
    const length = yield* cx.sites.routeLength(site(ends.from), site(ends.to));
    if ("coming" in length) return { answer: { is: "coming", seconds: length.coming } };
    if (length.length === null) return { answer: no("no_way", "No lane or road joins those two yards") };
    const why = joinDocks(now.yard, joined, length.length);
    if (why !== null) return { answer: no("not_joined", why) };
    // The route by its own name, never given again, and where it loads.
    const made = now.yard.routes.at(-1);
    if (made === undefined) return { answer: no("not_joined", "The route was not joined") };
    const [route, dock] = [made.id, dockOf(made)];
    const joining = (rev: number): Joining => ({ is: "joined", route, dock, length: length.length ?? 0, rev });
    return yield* toKeep<Joining>(cx.deps, now.yard, null, [], Effect.void, joining);
  });

/** A cart's checks that need no catching up: the route of that name there, and short of the most carts (the Coins are weighed once the yard is now, its till grown). */
const buyable = (route: number) => (kept: Read) =>
  Effect.sync((): RouteRefusal | null => {
    const r = kept.yard === null ? undefined : routeNamed(kept.yard, route);
    if (r === undefined) return no("no_such_route", "That route has ended");
    return cartPrice(r.carts) === null ? no("not_bought", `A route has at most ${CARTS_MOST} carts`) : null;
  });

/** Buys the route of a name (`Route.id`) another cart at the price the page showed (`asked`), tried once through `throughNow`. */
const buyOnce = (cx: Keeping, playing: Playing, route: number, asked: number) =>
  throughNow(cx.deps, playing, "cart", buyable(route), buyNow(cx, playing, route, asked));

/** A cart bought on the yard brought to now, at the price the page showed: weighed against the balance and the till as they are now, kept with the Coins. */
const buyNow = (cx: Keeping, playing: Playing, route: number, asked: number) => (now: Now) =>
  Effect.gen(function* (): Effect.fn.Return<Changed<Buying>, Lost> {
    const player = playing.playerId;
    const r = now.yard === null ? undefined : routeNamed(now.yard, route);
    if (now.yard === null || r === undefined) return { answer: no("no_such_route", "That route has ended") };
    const purse = yield* purseOf(cx.deps, player);
    const bought = buyCart(now.yard, route, purse.balance, asked);
    if (!bought.ok) return { answer: no("not_bought", bought.why) };
    // The price weighed against the balance as the transaction reads it.
    const also = Effect.gen(function* () {
      if ((yield* cx.deps.coins.balance(player)) !== purse.balance) return yield* new Lost();
    });
    const entries = entriesOf(bought.coins, player, now.born);
    const { carts } = r;
    return yield* toKeep<Buying>(cx.deps, now.yard, null, entries, also, (rev) => ({ is: "bought", carts, rev }));
  });

/**
 * The lengths a player's routes take for a home moving to `site`, by the routes' order: each with an
 * end at home measured anew from the plan, the sites' thread laying what it needs (`routeLength`), any
 * other as it is. Coming while a part it needs is laid; refused where no lane or road joins the new site
 * to the other end. `placeOn` moves the routes' ends with their docks and takes these lengths.
 */
export const lengthsFor = (sites: Sites, yard: Yard | null, site: number) =>
  Effect.gen(function* (): Effect.fn.Return<{ readonly lengths: readonly number[] } | Coming | Refusal> {
    const lengths: number[] = [];
    for (const r of yard?.routes ?? []) {
      if (r.from !== null && r.to !== null) {
        lengths.push(r.length);
        continue;
      }
      const got = yield* sites.routeLength(r.from ?? site, r.to ?? site);
      if ("coming" in got) return { is: "coming", seconds: got.coming };
      if (got.length === null) return refused("no_road", "No lane or road joins that site to one of your outposts");
      lengths.push(got.length);
    }
    return { lengths };
  });

/** The town of a site of the player's (a home's or an outpost's), as its claim says; none for a site with no claim. */
const townOf = (cx: Keeping, site: number) =>
  Effect.map(cx.deps.claims.ofSite(site), (c) => (Option.isSome(c) ? c.value.town : -1));

/** A yard a loading dock may send to, its length worked out from the plan where it has a cart dock: coming while a part it needs is laid. */
const sendTo = (
  cx: Keeping,
  yard: Yard,
  ends: { readonly from: number; readonly to: number },
  s: ReturnType<typeof sendsFrom>["yards"][number],
) =>
  Effect.gen(function* (): Effect.fn.Return<SendTo | Coming> {
    const town = yield* townOf(cx, ends.to);
    const to = yardAt(yard, s.site);
    const none = { site: s.site, town, drop: null, length: null, round: null };
    if (s.drop === null || to === null) return { ...none, refused: { code: "not_joined", message: s.why ?? "" } };
    const got = yield* cx.sites.routeLength(ends.from, ends.to);
    if ("coming" in got) return { is: "coming", seconds: got.coming };
    if (got.length === null)
      return { ...none, refused: { code: "no_way", message: "No lane or road joins those two yards" } };
    const drop = { x: s.drop % to.land.w, y: Math.floor(s.drop / to.land.w) };
    return { site: s.site, town, drop, length: got.length, round: roundTrip(got.length), refused: null };
  });

/**
 * Where the loading dock in the player's yard of `from` (null: the home), on `load`, may send: the
 * rules' list (`sendsFrom`) on the yard as kept, each yard with a cart dock measured on the sites'
 * thread; coming while a part a length needs is laid.
 */
const sendsOf = (
  cx: Keeping,
  playing: Playing,
  from: number | null,
  load: { readonly x: number; readonly y: number },
) =>
  Effect.gen(function* (): Effect.fn.Return<Sending> {
    const read = yield* yardOf(cx.deps, playing.playerId);
    if ("is" in read) return read;
    const home = yield* cx.deps.claims.homeOf(playing.playerId);
    if (read.yard === null || Option.isNone(home)) return no("no_home", "Take a home before a route");
    const y = yardAt(read.yard, from);
    if (y === null) return no("no_such_yard", "You have no yard there");
    const offered = sendsFrom(read.yard, from, at(y, load.x, load.y));
    const site = (s: number | null): number => s ?? home.value.site;
    const yards: SendTo[] = [];
    for (const s of offered.yards) {
      const one = yield* sendTo(cx, read.yard, { from: site(from), to: site(s.site) }, s);
      if ("is" in one) return one;
      yards.push(one);
    }
    const why = offered.why === null ? null : { code: "not_joined", message: offered.why };
    return { is: "sends", carries: CART_HOLDS, refused: why, yards };
  });

/** After a route joined or a cart bought, the marks follow (a mark says each route's carts). */
const marked = (cx: Keeping) => (done: { readonly is: string }) =>
  done.is === "joined" || done.is === "bought" ? cx.markSoon : Effect.void;

export const routesOn = (cx: Keeping) => ({
  join: (playing: Playing, ends: Ends) =>
    retried(joinOnce(cx, playing, ends), no("not_joined", "Your yard changed as the route was joined. Try again")).pipe(
      Effect.tap(marked(cx)),
    ),
  buyCart: (playing: Playing, route: number, asked: number) =>
    retried(
      buyOnce(cx, playing, route, asked),
      no("not_bought", "Your yard changed as the cart was bought. Try again"),
    ).pipe(Effect.tap(marked(cx))),
  sends: (playing: Playing, from: number | null, load: { readonly x: number; readonly y: number }) =>
    sendsOf(cx, playing, from, load),
});

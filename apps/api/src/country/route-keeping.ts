/**
 * Routes between a player's yards (`docs/COUNTRY.md` 10, the Works' `routes.ts`): joining a loading
 * dock in one yard to a cart dock in another, the route's length worked out once on the sites' thread
 * from the plan's lanes and roads between the two sites' gates (`routeLength`), and buying a route
 * another cart. Each is the Works' rules' (`joinDocks`, `buyCart`) on the yard as read, kept in its one
 * transaction over the `rev` it was read at, a cart's Coins weighed against the balance the
 * transaction reads and keyed as a command's are; after it the yard's watchers are told it changed,
 * and the marks follow.
 */
import type { PlayerId } from "@sequoia-leaf/core";
import { at, buyCart, cartPrice, CARTS_MOST, joinDocks, type Yard, yardAt } from "@sequoia-leaf/factory";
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
  | { readonly is: "joined"; readonly route: number; readonly length: number; readonly rev: number };
export type Buying =
  Shut | Unreadable | RouteRefusal | { readonly is: "bought"; readonly carts: number; readonly rev: number };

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
    const route = now.yard.routes.length - 1;
    const joining = (rev: number): Joining => ({ is: "joined", route, length: length.length ?? 0, rev });
    return yield* toKeep<Joining>(cx.deps, now.yard, null, [], Effect.void, joining);
  });

/** A cart's checks that need no catching up: the route there, and short of the most carts (the Coins are weighed once the yard is now, its till grown). */
const buyable = (route: number) => (kept: Read) =>
  Effect.sync((): RouteRefusal | null => {
    const r = kept.yard?.routes[route];
    if (r === undefined) return no("no_such_route", "There is no such route");
    return cartPrice(r.carts) === null ? no("not_bought", `A route has at most ${CARTS_MOST} carts`) : null;
  });

/** Buys a route another cart, tried once through `throughNow`. */
const buyOnce = (cx: Keeping, playing: Playing, route: number) =>
  throughNow(cx.deps, playing, "cart", buyable(route), buyNow(cx, playing, route));

/** A cart bought on the yard brought to now: its price weighed against the balance and the till as they are now, kept with the Coins. */
const buyNow = (cx: Keeping, playing: Playing, route: number) => (now: Now) =>
  Effect.gen(function* (): Effect.fn.Return<Changed<Buying>, Lost> {
    const player = playing.playerId;
    const r = now.yard?.routes[route];
    if (now.yard === null || r === undefined) return { answer: no("no_such_route", "There is no such route") };
    const purse = yield* purseOf(cx.deps, player);
    const bought = buyCart(now.yard, route, purse.balance);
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

/** After a route joined or a cart bought, the marks follow (a mark says each route's carts). */
const marked = (cx: Keeping) => (done: { readonly is: string }) =>
  done.is === "joined" || done.is === "bought" ? cx.markSoon : Effect.void;

export const routesOn = (cx: Keeping) => ({
  join: (playing: Playing, ends: Ends) =>
    retried(joinOnce(cx, playing, ends), no("not_joined", "Your yard changed as the route was joined. Try again")).pipe(
      Effect.tap(marked(cx)),
    ),
  buyCart: (playing: Playing, route: number) =>
    retried(buyOnce(cx, playing, route), no("not_bought", "Your yard changed as the cart was bought. Try again")).pipe(
      Effect.tap(marked(cx)),
    ),
});

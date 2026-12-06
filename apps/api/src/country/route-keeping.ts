/**
 * Routes between a player's yards (`docs/COUNTRY.md` 10, the Works' `routes.ts`): joining a loading
 * dock in one yard to a cart dock in another, the route's length worked out once on the sites' thread
 * from the plan's lanes and roads between the two sites' gates (`routeLength`), and buying a route
 * another cart. Each is the Works' rules' (`joinDocks`, `buyCart`) on the yard as read, kept in its one
 * transaction over the `rev` it was read at, a cart's Coins weighed against the balance the
 * transaction reads and keyed as a command's are; after it the yard's watchers are told it changed,
 * and the marks follow.
 */
import { at, buyCart, FACTORY, joinDocks, type Yard, yardAt } from "@sequoia-leaf/factory";
import { Clock, Effect, Option, Result } from "effect";

import { coinKey } from "../play/coins.ts";
import { GAMES } from "../play/games.ts";
import type { Playing } from "../play/service.ts";
import { Lost, NOTHING_DONE } from "../play/write.ts";
import {
  type Coming,
  heldOf,
  type Refusal,
  refused,
  type Shut,
  type Unreadable,
  writingOf,
  yardNow,
} from "./home-keeping.ts";
import { type Keeping, keptWith, Moved, purseOf, retried, told } from "./outpost-keeping.ts";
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

/** Joins two docks by a route, tried once. */
const joinOnce = (cx: Keeping, playing: Playing, ends: Ends) =>
  Effect.gen(function* (): Effect.fn.Return<Joining, Lost> {
    const player = playing.playerId;
    const read = yield* yardNow(cx.deps, playing);
    if ("is" in read) return read;
    const home = yield* cx.deps.claims.homeOf(player);
    if (read.yard === null || Option.isNone(home)) return no("no_home", "Take a home before a route");
    if (ends.from === ends.to) return no("same_yard", "A route joins two of your yards");
    const [a, b] = [yardAt(read.yard, ends.from), yardAt(read.yard, ends.to)];
    if (a === null || b === null) return no("no_such_yard", "You have no yard there");
    const site = (s: number | null): number => s ?? home.value.site;
    const length = yield* cx.sites.routeLength(site(ends.from), site(ends.to));
    if ("coming" in length) return { is: "coming", seconds: length.coming };
    if (length.length === null) return no("no_way", "No lane or road joins those two yards");
    const joined = {
      from: ends.from,
      load: at(a, ends.load.x, ends.load.y),
      to: ends.to,
      drop: at(b, ends.drop.x, ends.drop.y),
    };
    const why = joinDocks(read.yard, joined, length.length);
    if (why !== null) return no("not_joined", why);
    const kept = FACTORY.encode(read.yard);
    const held = yield* heldOf(cx.deps, kept, read.stored?.postcard ?? null, null, null);
    if (held === null) return yield* Effect.die(new Error("The yard with a new route does not read back"));
    const keeping = writingOf(playing, read.stored, kept, held, yield* Clock.currentTimeMillis);
    const done = yield* Effect.result(keptWith(cx.deps, keeping, Effect.void));
    if (Result.isFailure(done)) return yield* new Lost();
    yield* told(cx, player, done.success.rev);
    return { is: "joined", route: read.yard.routes.length - 1, length: length.length, rev: done.success.rev };
  });

/** Buys a route another cart, tried once. */
const buyOnce = (cx: Keeping, playing: Playing, route: number) =>
  Effect.gen(function* (): Effect.fn.Return<Buying, Lost> {
    const player = playing.playerId;
    const read = yield* yardNow(cx.deps, playing);
    if ("is" in read) return read;
    if (read.yard?.routes[route] === undefined) return no("no_such_route", "There is no such route");
    const now = yield* Clock.currentTimeMillis;
    const purse = yield* purseOf(cx.deps, player);
    const bought = buyCart(read.yard, route, purse.balance);
    if (!bought.ok) return no("not_bought", bought.why);
    const kept = FACTORY.encode(read.yard);
    const held = yield* heldOf(cx.deps, kept, read.stored?.postcard ?? null, null, null);
    if (held === null) return yield* Effect.die(new Error("The yard with a new cart does not read back"));
    const [game, born] = [GAMES.works.id, read.stored?.born ?? 0];
    const entries = bought.coins
      .filter((c) => c.amount !== 0)
      .map((c) => ({
        amount: c.amount,
        reason: c.reason,
        game,
        key: coinKey(game, player, born, c.key),
        free: c.free === true,
      }));
    const keeping = { ...writingOf(playing, read.stored, kept, held, now), done: { ...NOTHING_DONE, entries } };
    const first = Effect.gen(function* () {
      // The price weighed against the balance as this transaction reads it.
      if ((yield* cx.deps.coins.balance(player)) !== purse.balance) return yield* new Moved();
    });
    const done = yield* Effect.result(keptWith(cx.deps, keeping, first));
    if (Result.isFailure(done)) return yield* new Lost();
    yield* told(cx, player, done.success.rev);
    return { is: "bought", carts: read.yard.routes[route]?.carts ?? 0, rev: done.success.rev };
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

export const routesOn = (cx: Keeping) => ({
  join: (playing: Playing, ends: Ends) =>
    retried(joinOnce(cx, playing, ends), no("not_joined", "Your yard changed as the route was joined. Try again")),
  buyCart: (playing: Playing, route: number) =>
    retried(buyOnce(cx, playing, route), no("not_bought", "Your yard changed as the cart was bought. Try again")),
});

/**
 * The cart routes the page knows (`docs/COUNTRY.md` 10), one list for whatever draws them (`carts.ts`,
 * and through it the far rungs' markers): Leaf's public list of every route (`GET
 * /v1/game/country/routes`, `apps/api`'s `country/route-marks.ts`), joined with your own routes from
 * your state (`ownRoutes`), so a route you make is drawn from the frame it is made, not from the next
 * asking. A site's mark no longer says a route: the list is the one way to know another's.
 *
 * - **Asking.** The list is asked for when the page first wants it, and again a minute after it was
 *   last asked (`ASK_EVERY_MS`), with the tag it holds (`If-None-Match`): Leaf answers `304` while no
 *   route changed, and `404` while the country is shut (no routes). One asking at a time; one that
 *   fails is asked again a minute later.
 * - **Joining.** Each route is keyed by its identity (`routeId`: its owner's player and its number). Yours from your state win over the
 *   list's (they are newer: carts bought this frame), keeping the legs and towns the list gives them
 *   where your state has none; one the list has not yet has none, and its carts wait for them (`carts.ts`
 *   works them out from the plan where it can). The same list is given back while nothing changed, so
 *   whoever holds ways by it (`carts.ts`, `#hold`) does nothing again.
 */
import { TICK_MS } from "@sequoia-leaf/factory";

import { routeKey } from "./kept.ts";

/**
 * A cart route as the page knows it: whose (their name, none while Leaf knows none), which it is (its
 * owner's player and its number among their routes, the one a cart is bought on: `routeId`), between
 * which two sites, how long in road tiles and how many carts, and when its carts began (Leaf's clock,
 * milliseconds); and its three legs' lengths in whole tiles (out, the roads, in) and the towns at its
 * ends, none while they are not known, when its carts are not drawn.
 */
export interface KnownRoute {
  readonly owner: string | null;
  readonly player: string | null;
  readonly route: number | null;
  readonly from: number;
  readonly to: number;
  readonly length: number;
  readonly carts: number;
  readonly since: number;
  readonly legs: readonly [number, number, number] | null;
  readonly towns: readonly [number, number] | null;
}

/** Where Leaf lists every route, and how long after an asking it is asked again. */
export const ROUTES_PATH = "/v1/game/country/routes";
export const ASK_EVERY_MS = 60_000;

const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const field = (v: unknown, k: string): unknown => (typeof v === "object" && v !== null ? Reflect.get(v, k) : undefined);

/** A route's legs as Leaf says them: three whole lengths adding up to its length; none for anything else. */
function legsOf(v: unknown, length: number): readonly [number, number, number] | null {
  if (!Array.isArray(v) || v.length !== 3) return null;
  const [o, m, i]: unknown[] = v;
  if (!isNumber(o) || !isNumber(m) || !isNumber(i) || o < 0 || m < 0 || i < 0 || o + m + i !== length) return null;
  return [o, m, i];
}

/** The towns at a route's ends as Leaf says them; none for anything else. */
function townsOf(v: unknown): readonly [number, number] | null {
  if (!Array.isArray(v) || v.length !== 2) return null;
  const [a, b]: unknown[] = v;
  return isNumber(a) && isNumber(b) ? [a, b] : null;
}

/**
 * A route's identity: its owner's player and its number among their routes. Two routes between the
 * same two sites are two routes; none for a route Leaf did not number.
 */
export const routeId = (r: Pick<KnownRoute, "player" | "route">): string | null =>
  r.player === null || r.route === null ? null : `${r.player}#${r.route}`;

/** A route as Leaf's list says it; null for one that does not read. */
export function listedRoute(v: unknown): KnownRoute | null {
  const [from, to, length, carts, since, name] = ["from", "to", "length", "carts", "since", "name"].map((k) =>
    field(v, k),
  );
  if (!isNumber(from) || !isNumber(to) || !isNumber(length) || !isNumber(carts) || !isNumber(since)) return null;
  if (length <= 0 || carts < 1) return null;
  const [player, route] = [field(v, "owner"), field(v, "route")];
  return {
    owner: typeof name === "string" ? name : null,
    player: typeof player === "string" ? player : null,
    route: isNumber(route) ? route : null,
    from,
    to,
    length,
    carts: Math.floor(carts),
    since,
    legs: legsOf(field(v, "legs"), length),
    towns: townsOf(field(v, "towns")),
  };
}

/** Leaf's list as it answers it: its tag and its routes, each that reads; null for an answer that is not one. */
export function readList(v: unknown): { readonly tag: string; readonly routes: readonly KnownRoute[] } | null {
  const [tag, routes] = [field(v, "tag"), field(v, "routes")];
  if (typeof tag !== "string" || !Array.isArray(routes)) return null;
  return { tag, routes: routes.flatMap((r: unknown) => listedRoute(r) ?? []) };
}

/** How the page asks Leaf for the list: a path and the tag it holds (none at first). */
export interface ListNet {
  get(path: string, tag: string | null): Promise<Response>;
}

/** Leaf's list of every route, as last answered, asked again a minute after each asking. */
export class RouteList {
  #tag: string | null = null;
  #routes: readonly KnownRoute[] = [];
  #askedAt = Number.NEGATIVE_INFINITY;
  #asking = false;
  /** How many times it was asked, and how many answers brought a new list: for a test and a review page. */
  readonly counts = { asked: 0, changed: 0 };

  /** The routes Leaf listed last: none before its first answer, or while the country is shut. */
  get listed(): readonly KnownRoute[] {
    return this.#routes;
  }

  /** A frame at `now` (the page's clock, milliseconds): asked for, the first time and a minute after it was last asked, one asking at a time. */
  step(net: ListNet, now: number): void {
    if (this.#asking || now - this.#askedAt < ASK_EVERY_MS) return;
    this.#askedAt = now;
    this.#asking = true;
    this.counts.asked++;
    void this.#ask(net).finally(() => {
      this.#asking = false;
    });
  }

  async #ask(net: ListNet): Promise<void> {
    const answer = await net.get(ROUTES_PATH, this.#tag).catch(() => null);
    if (answer === null || answer.status === 304) return;
    if (answer.status === 404) {
      [this.#tag, this.#routes] = [null, []];
      return;
    }
    if (answer.status !== 200) return;
    const list = readList(await answer.json().catch(() => null));
    if (list === null) return;
    [this.#tag, this.#routes] = [list.tag, list.routes];
    this.counts.changed++;
  }
}

/** One of your own routes as your state holds it: its two docks' sites (none for your home's), its length, carts and start (in your yard's ticks). */
export interface StateRoute {
  readonly from: number | null;
  readonly to: number | null;
  readonly length: number;
  readonly carts: number;
  readonly since: number;
}

/**
 * Your routes as your home holds them (`SHARED` with your outposts, whose own are the home's): your
 * home's site (where a route's end with no site lies), its routes, and the tick it stands at. Made from
 * the home alone (`homeRoutes`), never from the yard you stand in.
 */
export interface HomeRoutes {
  readonly homeSite: number | null;
  readonly tick: number;
  readonly routes: readonly StateRoute[];
}

/**
 * Your routes as your home holds them, from the page's state (`S`: its `home`, never the yard you
 * stand in, which an outpost is while you stand in it), and your home's site's number (`homeSite`,
 * the far map's: `CountryFar.homeSite`).
 */
export const homeRoutes = (
  state: { readonly home: { readonly tick: number; readonly routes: readonly StateRoute[] } },
  homeSite: number | null,
): HomeRoutes => ({ homeSite, tick: state.home.tick, routes: state.home.routes });

/**
 * Your own routes from your home (`HomeRoutes`), Leaf's clock now `leafNow`, you `me` (your player, and
 * your name where known): each between its two sites, numbered as Leaf numbers it (its place among
 * your routes), its start on Leaf's clock as Leaf lists it (the tick it began, as far back from now as
 * the ticks since; `route-marks.ts`). None with no home site.
 */
export function ownRoutes(
  y: HomeRoutes,
  leafNow: number,
  me: { readonly player: string; readonly name: string | null },
): KnownRoute[] {
  const home = y.homeSite;
  if (home === null) return [];
  return y.routes.flatMap((r, n) =>
    r.length <= 0 || r.carts < 1
      ? []
      : [
          {
            owner: me.name,
            player: me.player,
            route: n,
            from: r.from ?? home,
            to: r.to ?? home,
            length: r.length,
            carts: r.carts,
            since: leafNow - (y.tick - r.since) * TICK_MS,
            legs: null,
            towns: null,
          },
        ],
  );
}

/** One of your routes as one key: which it is, its sites, length and carts. Its start, worked out from your yard's tick each frame, moves by less than a tick between frames and is not part of it: the start a route was first joined with is kept. */
const ownKey = (r: KnownRoute): string => `${routeId(r)}:${routeKey(r.from, r.to)}:${r.length}:${r.carts}`;

/** The last joining: the list and your own routes it was made of, and what it gave. */
const joined: { listed: readonly KnownRoute[] | null; own: string; routes: readonly KnownRoute[] } = {
  listed: null,
  own: "",
  routes: [],
};

/**
 * The routes the page knows: Leaf's list (`listed`) joined with your own (`own`, `ownRoutes`) by each
 * route's identity (`routeId`), yours in the list's place where it has them (with its legs and towns
 * where yours have none), after it where it has not yet; the same list given back while neither
 * changed. Two routes between the same two sites are two, never one.
 */
export function knownRoutes(listed: readonly KnownRoute[], own: readonly KnownRoute[]): readonly KnownRoute[] {
  const key = own.map(ownKey).join("|");
  if (joined.listed === listed && joined.own === key) return joined.routes;
  const mine = new Map(own.map((r) => [routeId(r) ?? ownKey(r), r]));
  const routes = listed.map((r) => {
    const id = routeId(r);
    const yours = id === null ? undefined : mine.get(id);
    if (id === null || yours === undefined) return r;
    mine.delete(id);
    return { ...yours, legs: yours.legs ?? r.legs, towns: yours.towns ?? r.towns };
  });
  Object.assign(joined, { listed, own: key, routes: [...routes, ...mine.values()] });
  return joined.routes;
}

/**
 * The claims as the country's room tells them (`docs/COUNTRY.md` 8): each a mark at its site's gate,
 * keyed by the site, saying the site, its kind, its owner's player id and name, its land record,
 * and the cart routes leaving it: each the site it goes to, its length in road tiles, its carts and
 * the moment of Leaf's clock its carts began, from which a page works out where every cart is
 * (`cartAtTime` in the Works' `routes.ts`); and its three legs' lengths and the towns at its ends,
 * so that a page holding neither town's part can still put a cart on the roads between them. Whoever hears the gate's cell is told it as they come into hearing of it and whenever it
 * changes (`live/country.ts`).
 *
 * The marks are kept to the claims as kept (`markClaims`): as Leaf starts, as a home is taken, and
 * each minute, so that a name that changed, or a claim a merge let go, changes the room within a
 * minute; a claim whose mark says what it said already tells nobody anything.
 */
import { TILE_UNITS } from "@sequoia-leaf/core";

import type { Country } from "../live/country.ts";
import type { Claim } from "./claims.ts";

/** A claim's mark's key. */
export const markKey = (site: number): string => `site:${site}`;

/** What a claim's mark says. */
export interface MarkBody {
  readonly site: number;
  readonly kind: Claim["kind"];
  readonly owner: string;
  readonly name: string | null;
  readonly land: string;
  /** The cart routes leaving the site: none for most. */
  readonly routes?: readonly MarkRoute[];
}

/** A route's three legs' lengths in whole tiles (out of its site, the roads between the towns, into the far site) and the towns at its ends (`legsOf` in `packages/country`). */
export interface MarkLegs {
  readonly legs: readonly [number, number, number];
  readonly towns: readonly [number, number];
}

/** A cart route as a mark says it: with its legs once the sites' thread has worked them out. */
export interface MarkRoute extends Partial<MarkLegs> {
  /**
   * Its loading dock: the yard it stands in (an outpost's site; none for the owner's home, which may
   * move and takes its docks with it) and its tile. With its owner, the route's identity: one dock, one
   * route, so two routes between the same two sites are two.
   */
  readonly dock: { readonly site: number | null; readonly tile: number };
  /** Its number among its owner's routes now (`POST /routes/:route/carts`): it moves when an earlier route ends, so it is never the route's identity. */
  readonly route: number;
  readonly to: number;
  readonly length: number;
  readonly carts: number;
  readonly since: number;
}

/** A claim's mark, at the middle of its gate's tile, with its owner's name (null while Leaf knows none). */
export const markOf = (
  claim: Claim,
  name: string | null,
  routes: readonly MarkRoute[] = [],
): { x: number; y: number; body: MarkBody } => ({
  x: claim.gateX * TILE_UNITS + TILE_UNITS / 2,
  y: claim.gateY * TILE_UNITS + TILE_UNITS / 2,
  body: {
    site: claim.site,
    kind: claim.kind,
    owner: claim.playerId,
    name,
    land: claim.landId,
    ...(routes.length === 0 ? {} : { routes }),
  },
});

/**
 * Makes the room's claims' marks the claims kept: puts each whose mark is new or says something
 * else now, and drops each whose claim is gone. `marked` is what each site's mark said when last
 * put, by site, which this keeps. Says how many marks it put and dropped.
 */
export function markClaims(
  room: Country,
  claims: readonly Claim[],
  names: ReadonlyMap<string, string>,
  marked: Map<number, string>,
  routes: ReadonlyMap<number, readonly MarkRoute[]> = new Map(),
): { readonly put: number; readonly dropped: number } {
  const kept = new Set<number>();
  let put = 0;
  for (const claim of claims) {
    kept.add(claim.site);
    const { x, y, body } = markOf(claim, names.get(claim.playerId) ?? null, routes.get(claim.site));
    const said = JSON.stringify(body);
    if (marked.get(claim.site) === said) continue;
    room.mark(markKey(claim.site), x, y, body);
    marked.set(claim.site, said);
    put++;
  }
  const gone = [...marked.keys()].filter((site) => !kept.has(site));
  for (const site of gone) {
    room.unmark(markKey(site));
    marked.delete(site);
  }
  return { put, dropped: gone.length };
}

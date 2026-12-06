/**
 * The claims as the country's room tells them (`docs/COUNTRY.md` 8): each a mark at its site's gate,
 * keyed by the site, saying the site, its kind, its owner's player id and name, and its land
 * record. Whoever hears the gate's cell is told it as they come into hearing of it and whenever it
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
}

/** A claim's mark, at the middle of its gate's tile, with its owner's name (null while Leaf knows none). */
export const markOf = (claim: Claim, name: string | null): { x: number; y: number; body: MarkBody } => ({
  x: claim.gateX * TILE_UNITS + TILE_UNITS / 2,
  y: claim.gateY * TILE_UNITS + TILE_UNITS / 2,
  body: { site: claim.site, kind: claim.kind, owner: claim.playerId, name, land: claim.landId },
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
): { readonly put: number; readonly dropped: number } {
  const kept = new Set<number>();
  let put = 0;
  for (const claim of claims) {
    kept.add(claim.site);
    const { x, y, body } = markOf(claim, names.get(claim.playerId) ?? null);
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

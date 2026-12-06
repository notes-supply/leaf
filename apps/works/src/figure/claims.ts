/**
 * The claims you hear in the country (`docs/COUNTRY.md` 8): each a mark the country's room puts at
 * its site's gate (`apps/api`'s `country/marks.ts`), saying the site, its kind, its owner's player id
 * and name, and its land record. From them: whose site a place is on or beside, for the country's
 * interface (`ui/abroad.ts`), and a sign at each claimed gate with its owner's name (`art/gate-sign.ts`).
 * A site nobody holds has no mark, and shows nothing.
 */
import { PIXEL_UNITS } from "@sequoia-leaf/core";
import type { Place } from "@sequoia-leaf/factory";
import type { Mark } from "@sequoia-leaf/kit/country.ts";
import type { Region } from "@sequoia-leaf/land";

import { fromCountry, toCountry } from "../origin.ts";

/** Pixels of the art to a tile. */
const PX = 16;
/** How near a claimed site's box a place is beside it, in tiles. */
export const BESIDE = 16;

/** A claim as its mark says it, its gate where the page draws it (the middle of the gate's tile, the page's pixels). */
export interface Claim {
  readonly site: number;
  readonly kind: "home" | "outpost" | "estate";
  /** The owner's player id, and their name (null while Leaf knows none). */
  readonly owner: string;
  readonly name: string | null;
  readonly land: string;
  readonly gate: Place;
}

const KINDS: readonly Claim["kind"][] = ["home", "outpost", "estate"];

/** A mark of the room as a claim: null for any other mark, or one that does not read. */
export function claimOf(mark: Mark): Claim | null {
  const b = mark.body;
  if (typeof b !== "object" || b === null || !mark.key.startsWith("site:")) return null;
  const body: Record<string, unknown> = { ...b };
  const kind = KINDS.find((k) => k === body.kind);
  const { site, owner, name, land } = body;
  if (kind === undefined || typeof site !== "number" || typeof owner !== "string" || typeof land !== "string")
    return null;
  const gate = fromCountry(mark.x / PIXEL_UNITS, mark.y / PIXEL_UNITS);
  return { site, kind, owner, name: typeof name === "string" ? name : null, land, gate };
}

/** The claims among the room's marks. */
export const claimsIn = (marks: Iterable<Mark>): Claim[] => [...marks].flatMap((m) => claimOf(m) ?? []);

/** Whose site a place is on, or beside: the claim, and whether the place is on its site. */
export interface Whose {
  readonly claim: Claim;
  readonly on: boolean;
}

/**
 * The claimed site a place (the page's pixels) is on, by its outline (`siteAt`), or else the nearest it
 * is beside (within `BESIDE` tiles of its box); null where it is near none. A site's box is the plan's
 * (`sitesIn`), and boxes may lie over each other where outlines never do.
 */
export function whoseAt(
  region: { readonly layout: Pick<Region["layout"], "sitesIn" | "siteAt"> },
  claims: readonly Claim[],
  p: Place,
): Whose | null {
  if (claims.length === 0) return null;
  const at = toCountry(p.x, p.y);
  const [tx, ty] = [Math.floor(at.x / PX), Math.floor(at.y / PX)];
  // On a site by its outline, which no other site's shares (boxes may lie over each other).
  const under = region.layout.siteAt(tx, ty);
  const own = under === undefined ? undefined : claims.find((c) => c.site === under.n);
  if (own !== undefined) return { claim: own, on: true };
  const sites = region.layout.sitesIn(tx - BESIDE, ty - BESIDE, tx + BESIDE + 1, ty + BESIDE + 1);
  let best: Whose | null = null;
  let near = Number.POSITIVE_INFINITY;
  for (const s of sites) {
    const claim = claims.find((c) => c.site === s.n);
    if (claim === undefined) continue;
    const dx = Math.max(s.x - tx, 0, tx - (s.x + s.w - 1));
    const dy = Math.max(s.y - ty, 0, ty - (s.y + s.h - 1));
    const far = Math.max(dx, dy);
    if (far <= BESIDE && far < near) [best, near] = [{ claim, on: false }, far];
  }
  return best;
}

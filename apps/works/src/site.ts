/**
 * Where the running yard stands in the country: the site its land record was made for. A land record
 * is the site's box and no more (`packages/factory`, `landrecord.ts`), so where that box lies is told
 * apart, by Leaf, by the record's id: the site's kind, its town, its box and gate in tiles of the
 * country, and its owner's name, or nothing for a land on no claim (leaf#421, the server's side of
 * taking a home). `siteOf` is the one place the page asks; until Leaf answers there, it answers what
 * a review page told it (`standsOn`, `review/site-said.ts`), and every yard the page opens stands alone,
 * as before, nothing of the country asked for.
 */
import type { Land } from "@sequoia-leaf/factory";
import type { Pt } from "@sequoia-leaf/kit/util.ts";

/** A site a yard stands on, as Leaf says it: its box and its gate in tiles of the country. */
export interface Site {
  readonly kind: "home" | "outpost" | "estate";
  readonly town: number;
  readonly box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  readonly gate: Pt;
  readonly owner: string;
}

const told: { site: Promise<Site | null> } = { site: Promise.resolve(null) };

/** A review page says, as soon as it can, which site the running yard stands on (null: it stands alone). */
export function standsOn(site: Promise<Site | null>): void {
  told.site = site;
}

/** The site a yard's land is on: none for the guild land, which is no record; else as told (above). */
export async function siteOf(land: Land): Promise<Site | null> {
  if (land.id === undefined) return null;
  return await told.site;
}

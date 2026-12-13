/**
 * The world as the page last had it (`country-behind.ts` tells it as it comes, grown or not), and your home's site as Leaf
 * last said it (`country/wired.ts`): what names your outposts by their towns and lays your yards where their sites stand
 * (`yours.ts`, `neighbours.ts`), with nothing of the picture loaded for it.
 */
import type { Site, World } from "@sequoia-leaf/world";

export const worldKnown: { now: World | null; mine: number | null } = { now: null, mine: null };

/** Each world's sites by their numbers, found once. */
const byId = new WeakMap<World, ReadonlyMap<number, Site>>();

/** The site numbered `id` of the world the page has; none before it has come, or for none. */
export function siteKnown(id: number | null): Site | undefined {
  const w = worldKnown.now;
  if (w === null || id === null) return undefined;
  const sites = byId.get(w) ?? new Map(w.sites.map((s) => [s.id, s]));
  byId.set(w, sites);
  return sites.get(id);
}

/** The site a yard of yours stands on: its own for an outpost, Leaf's word for the home. */
export const yourSite = (site: number | null): Site | undefined => siteKnown(site ?? worldKnown.mine);

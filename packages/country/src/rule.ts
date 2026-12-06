/**
 * What a site's land is made under (`siteLand`, `docs/COUNTRY.md` section 6): its rule. A home's is
 * `homeRule`: the guild land at its heart out to the furthest ring the yard has reached, natural
 * plots of about 400 tiles round it, and in each ring of those at least what the guild land's ring of
 * that number holds of each thing that lies in the ground. Outposts and estates (section 10) are
 * other rules through the same function: what differs between them is a value here, not code there.
 */
import type { ItemName } from "@sequoia-leaf/factory";
import type { TownKind } from "@sequoia-leaf/land";

/** The ten things that lie in the ground, as the factory names them: what a gatherer digs or gathers (coal since tier 9). */
export const DEPOSITS = [
  "deadfall",
  "stone",
  "ore",
  "clay",
  "sand",
  "resin",
  "salvage",
  "tar",
  "crystal",
  "coal",
] as const satisfies readonly ItemName[];
export type DepositName = (typeof DEPOSITS)[number];

export interface SiteRule {
  /**
   * Goes up with every change to what the rule makes. A land is made once and kept, so a land made
   * under one version is never made again under another; every choice the rule makes by chance is
   * salted with it, so a new version is a new land.
   */
  readonly version: number;
  /**
   * The guild land laid at the site's heart: its plots out to the furthest ring among those the yard
   * has reached (owns, has cleared or is clearing), by their ids; the homestead for a new yard. None
   * for an outpost: its house instead, on the plot nearest the gate, which comes with the claim.
   */
  readonly stamp: { readonly reached: readonly string[] } | null;
  /** A natural plot's tiles: about `about`, never fewer than `least`; and the most plots a land has, the stamp's with them. */
  readonly plots: { readonly about: number; readonly least: number; readonly most: number };
  /** How many times what the guild land's ring of the same number holds of each thing a ring of natural plots holds, at least. */
  readonly deposits: Readonly<Record<DepositName, number>>;
  /**
   * The things given a first place, no further out and no later than on the guild land (`FIRSTS`), on
   * the plot that will cost least, of the guild land's first bed `deposits` times: a home every thing,
   * which must give every tier what it needs no later or dearer; an outpost its town's two, so one rich
   * in them has them by its house (coal, which the guild land holds from its fourth ring, in an open
   * country outpost's second).
   */
  readonly firsts: readonly DepositName[];
  /**
   * Whether star crystal, and the salvage of the last ring before the fourth, lie past the plots that
   * open at step 5 whatever ring they are owed by: a home's, which needs neither before its fourth ring.
   * An outpost lays every thing by its ring, so one rich in them has them near its house.
   */
  readonly farOff: boolean;
}

/** None of each. */
export const noDeposits = (): Record<DepositName, number> => ({
  deadfall: 0,
  stone: 0,
  ore: 0,
  clay: 0,
  sand: 0,
  resin: 0,
  salvage: 0,
  tar: 0,
  crystal: 0,
  coal: 0,
});

/** The home rule's version: 2 lays coal (tier 9). */
export const HOME_VERSION = 2;

/** As much of each as the guild land's ring of the same number. */
const EVEN: Readonly<Record<DepositName, number>> = {
  deadfall: 1,
  stone: 1,
  ore: 1,
  clay: 1,
  sand: 1,
  resin: 1,
  salvage: 1,
  tar: 1,
  crystal: 1,
  coal: 1,
};

/** A home's rule, for a yard that has reached the plots of these ids (none for a new yard). */
export const homeRule = (reached: readonly string[] = []): SiteRule => ({
  version: HOME_VERSION,
  stamp: { reached },
  plots: { about: 400, least: 120, most: 250 },
  deposits: EVEN,
  firsts: DEPOSITS,
  farOff: true,
});

/** The outpost rule's version: 2 lays coal, and gives open country stone and coal. */
export const OUTPOST_VERSION = 2;
/** How many times a home's share an outpost holds of each of its town's two things. */
export const OUTPOST_SHARE = 4;
/**
 * The two things an outpost of each kind of town is rich in (`docs/COUNTRY.md` 10): hills ore and star
 * crystal (stone lies everywhere in hill ground already), a harbour sand and salvage, a wood's edge
 * deadfall and resin, a crossing clay and tar, and open country stone and coal, for tier 9's furnace
 * as the hills are for tiers 7 and 8. The capital takes no outposts.
 */
export const OUTPOST_THINGS: Readonly<Record<TownKind, readonly [DepositName, DepositName] | null>> = {
  metropolis: null,
  hills: ["ore", "crystal"],
  harbour: ["sand", "salvage"],
  "wood-edge": ["deadfall", "resin"],
  crossing: ["clay", "tar"],
  open: ["stone", "coal"],
};

/**
 * An outpost's rule in a town of a kind, or none for the capital: no stamp, natural plots as a home's,
 * priced and cleared from the guild land's second ring (`site.ts`), its town's two things
 * `OUTPOST_SHARE` times a home's share, and nothing else laid but what the seed's ground holds.
 */
export function outpostRule(kind: TownKind): SiteRule | null {
  const things = OUTPOST_THINGS[kind];
  if (things === null) return null;
  const deposits = noDeposits();
  for (const d of things) deposits[d] = OUTPOST_SHARE;
  return {
    version: OUTPOST_VERSION,
    stamp: null,
    plots: { about: 400, least: 120, most: 250 },
    deposits,
    firsts: things,
    farOff: false,
  };
}

/**
 * What a site's land is made under (`siteLand`): its rule. A home's is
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
  readonly stamp: {
    readonly reached: readonly string[];
    /** The yard's yard plot is the grown one (a new yard's, `first.ts`): its land is a new yard's, round it. */
    readonly grown: boolean;
  } | null;
  /** A natural plot's tiles: about `about`, never fewer than `least`; and the most plots a land has, the stamp's with them. */
  readonly plots: {
    readonly about: number;
    readonly least: number;
    readonly most: number;
    /** Plots in the guild land's rings to `rings` from a home's yard of about `about` tiles instead: a first purchase is never a lump. */
    readonly near?: { readonly rings: number; readonly about: number };
  };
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
  /**
   * What lies by an outpost's house on the plot it stands on, which comes with the claim: a bed `side`
   * tiles by `side` of each of its town's two things, every tile within the house's power, so the first
   * gatherer goes down at once (`deposits.ts`, `layHouse`). None for a home, whose stamp is its first plots.
   */
  readonly house: { readonly side: number } | null;
  /** How many times a home's clearing of the same size a natural plot's asks for: a home's 1, an outpost's less (`OUTPOST_CLEARING`). */
  readonly clearing: number;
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

/**
 * The home rule's version: 2 lays coal (tier 9); 3 grows a new yard's first land from the land (`first.ts`); 4 prices
 * natural plots by their ring's guild Coins a tile, and grows a new yard's role plots (`rings.ts`, `first.ts`).
 */
export const HOME_VERSION = 4;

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

/**
 * A home's rule, for a yard that has reached the plots of these ids (none for a new yard) and whose yard plot is the
 * grown one or not (`grownYard`; a new yard's is).
 */
export const homeRule = (reached: readonly string[] = [], grown = reached.length === 0): SiteRule => ({
  version: HOME_VERSION,
  stamp: { reached, grown },
  plots: { about: 400, least: 120, most: 250, near: { rings: 2, about: 200 } },
  deposits: EVEN,
  firsts: DEPOSITS,
  farOff: true,
  house: null,
  clearing: 1,
});

/**
 * The outpost rule's version: 2 lays coal, and gives open country stone and coal; 3 lays the house's
 * plot (its ground's own things, and a bed of each of its town's two things by the house) and halves
 * its natural plots' clearings; 4 gives a far town's outposts more of its two things (`OUTPOST_SHARES`).
 */
export const OUTPOST_VERSION = 4;
/** How many times a home's share an outpost holds of each of its town's two things, in a town near the capital (`OUTPOST_SHARES`' first band). */
export const OUTPOST_SHARE = 4;
/**
 * An outpost's share by how far its town's square lies from the capital's by road (`outpostShare`):
 * four times a home's within 15,000 tiles, six to 30,000, eight beyond, so a far town is worth its trip
 * in more of its two things, where tiles are what binds (star crystal, 0.8 a minute a tile at grade III).
 */
export const OUTPOST_SHARES: readonly { readonly within: number; readonly share: number }[] = [
  { within: 15_000, share: OUTPOST_SHARE },
  { within: 30_000, share: 6 },
  { within: Number.POSITIVE_INFINITY, share: 8 },
];
/** The share of an outpost in a town whose square lies `tiles` from the capital's by road. */
export const shareAt = (tiles: number): number =>
  OUTPOST_SHARES.find((band) => tiles <= band.within)?.share ?? OUTPOST_SHARE;
/**
 * The side of the bed of each of its town's two things by an outpost's house: two tiles by two, four
 * gatherers' worth, so its first go down at once and fill a route's first two carts at any distance
 * (320 things a minute at grade III), while the first beds of four times a home's lie on the plots it
 * clears.
 */
export const OUTPOST_HOUSE_BED = 2;
/**
 * How much of a home's clearing of the same size an outpost's plot asks for: half, as its goods come
 * by cart from home, so the first plot by the house is a few hours of a route, not days.
 */
export const OUTPOST_CLEARING = 0.5;
/**
 * The two things an outpost of each kind of town is rich in: hills ore and star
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
 * An outpost's rule in a town of a kind, its two things `share` times a home's share (the town's band,
 * `outpostShare`), or none for the capital: no stamp, natural plots as a home's,
 * priced and cleared from the guild land's second ring at `OUTPOST_CLEARING` of a home's clearing
 * (`site.ts`), its town's two things `OUTPOST_SHARE` times a home's share with a bed of each by the
 * house (`OUTPOST_HOUSE_BED`), and nothing else laid but what the seed's ground holds.
 */
export function outpostRule(kind: TownKind, share = OUTPOST_SHARE): SiteRule | null {
  const things = OUTPOST_THINGS[kind];
  if (things === null) return null;
  const deposits = noDeposits();
  for (const d of things) deposits[d] = share;
  return {
    version: OUTPOST_VERSION,
    stamp: null,
    plots: { about: 400, least: 120, most: 250 },
    deposits,
    firsts: things,
    farOff: false,
    house: { side: OUTPOST_HOUSE_BED },
    clearing: OUTPOST_CLEARING,
  };
}

/** Why a site's land cannot be made for a yard, in a player's words: the site is not offered to it. */
export class Refusal extends Error {}

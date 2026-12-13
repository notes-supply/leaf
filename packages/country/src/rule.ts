/**
 * What a site's land is made under (`siteLand`): its rule. A home's is
 * `homeRule`: the yard's own land round what it built, or a new yard's first land, natural
 * plots of about 400 tiles round it, and in each ring of those at least what the guild land's ring of
 * that number holds of each thing that lies in the ground. Outposts and estates (section 10) are
 * other rules through the same function: what differs between them is a value here, not code there.
 */
import type { ItemName, SeamSize } from "@sequoia-leaf/factory";
import type { TownKind } from "@sequoia-leaf/land";

import type { Built } from "./built.ts";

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
   * A home's: what its yard has built (`built.ts`), whose land is laid round it, or null for a new yard, whose first land
   * is grown round its depot (`first.ts`). None for an outpost: its house instead, on the plot nearest the gate, which
   * comes with the claim. `back` for a home the yard stood on and comes back to with a box no larger (`world_stood`): its
   * box is asked no clear ground round it there (13-12, the lead), its having stood there the proof it fits.
   */
  readonly home: { readonly built: Built | null; readonly back?: true } | null;
  /** A natural plot's tiles: about `about`, never fewer than `least`; and the most plots a land has, the yard's with them. */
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
   * gatherer goes down at once (`deposits.ts`, `layHouse`). None for a home, whose own plots are its first.
   */
  readonly house: { readonly side: number } | null;
  /** How many times a home's clearing of the same size a natural plot's asks for: a home's 1, an outpost's less (`OUTPOST_CLEARING`). */
  readonly clearing: number;
  /**
   * Whether the seed's ground lays its own things where they lie (clay, stone and sand, and a wood's drifts of deadfall):
   * a home's does; an outpost's holds nothing but its house's beds and its seams.
   */
  readonly ground: boolean;
  /**
   * An outpost's seams (`seams.ts`): how many seam tiles of each thing, all of richness `rich`, laid after the land's plots
   * are made, the first by the house's beds and the rest in rows on the plots it clears next. None for a home.
   */
  readonly seams: { readonly rich: SeamSize; readonly tiles: readonly (readonly [DepositName, number])[] } | null;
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
 * natural plots by their ring's guild Coins a tile, and grows a new yard's role plots (`rings.ts`, `first.ts`). A built
 * yard's land (12-10) is laid round what it built under the same version: no land of the kind was made before.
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

/** A home's rule, for a yard that has built what `built` says, or a new yard (null); `back` to a home it stood on. */
export const homeRule = (built: Built | null = null, back = false): SiteRule => ({
  version: HOME_VERSION,
  home: back ? { built, back: true } : { built },
  plots: { about: 400, least: 120, most: 250, near: { rings: 2, about: 200 } },
  deposits: EVEN,
  firsts: DEPOSITS,
  farOff: true,
  house: null,
  clearing: 1,
  ground: true,
  seams: null,
});

/**
 * The outpost rule's version: 2 lays coal, and gives open country stone and coal; 3 lays the house's
 * plot (its ground's own things, and a bed of each of its town's two things by the house) and halves
 * its natural plots' clearings; 4 gave a far town's outposts more of its two things; 5 (13-12, the lead) lays seams
 * instead of shares: 16 seam tiles of each of its town's two things (a hill's 30 ore and 2 star crystal) at the richness
 * its gate's road from the capital gives (`richAt`), and nothing else in the ground but the house's beds.
 */
export const OUTPOST_VERSION = 5;
/** Seam tiles of each of its town's two things an outpost's land holds (`OUTPOST_SEAMS`). */
export const SEAM_TILES = 16;
/** A hill outpost's seam tiles: its two things' share of 32 tiles, star crystal being slow (13-12, the lead). */
const HILL_SEAMS: readonly (readonly [DepositName, number])[] = [
  ["ore", 30],
  ["crystal", 2],
];
/**
 * An outpost's richness by its gate's road from the capital's square, in road tiles (`richAt`): 20 up to 1,800, 30 up to
 * 2,300, 40 beyond (13-12, the lead). Fixed when its land is made, so a later road never moves it.
 */
export const RICH_BANDS: readonly { readonly within: number; readonly rich: SeamSize }[] = [
  { within: 1800, rich: 20 },
  { within: 2300, rich: 30 },
  { within: Number.POSITIVE_INFINITY, rich: 40 },
];
/** The richness of an outpost whose gate lies `road` road tiles from the capital's square; the farthest for no road. */
export const richAt = (road: number | null): SeamSize =>
  RICH_BANDS.find((band) => road !== null && road <= band.within)?.rich ?? 40;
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
 * as the hills are for tiers 7 and 8. The capital's outposts are open country's (13-12, the lead).
 */
export const OUTPOST_THINGS: Readonly<Record<TownKind, readonly [DepositName, DepositName]>> = {
  metropolis: ["stone", "coal"],
  hills: ["ore", "crystal"],
  harbour: ["sand", "salvage"],
  "wood-edge": ["deadfall", "resin"],
  crossing: ["clay", "tar"],
  open: ["stone", "coal"],
};

/** The seam tiles of each thing an outpost of a kind of town holds: 16 of each of its two things, a hill's 30 ore and 2 star crystal. */
export const outpostSeams = (kind: TownKind): readonly (readonly [DepositName, number])[] =>
  kind === "hills" ? HILL_SEAMS : OUTPOST_THINGS[kind].map((d) => [d, SEAM_TILES] as const);

/**
 * An outpost's rule in a town of a kind, its seams of richness `rich` (its gate's, `richAt`): no yard of its own, natural
 * plots as a home's, priced and cleared from the guild land's second ring at `OUTPOST_CLEARING` of a home's clearing
 * (`site.ts`), a bed of each of its town's two things by the house (`OUTPOST_HOUSE_BED`), its seams (`outpostSeams`), and
 * nothing else in the ground.
 */
export function outpostRule(kind: TownKind, rich: SeamSize): SiteRule {
  const things = OUTPOST_THINGS[kind];
  return {
    version: OUTPOST_VERSION,
    home: null,
    plots: { about: 400, least: 120, most: 250 },
    deposits: noDeposits(),
    firsts: things,
    farOff: false,
    house: { side: OUTPOST_HOUSE_BED },
    clearing: OUTPOST_CLEARING,
    ground: false,
    seams: { rich, tiles: outpostSeams(kind) },
  };
}

/** Why a site's land cannot be made for a yard, in a player's words: the site is not offered to it. */
export class Refusal extends Error {}

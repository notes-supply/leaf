/**
 * What a site's land is made under (`siteLand`, `docs/COUNTRY.md` section 6): its rule. A home's is
 * `homeRule`: the guild land at its heart out to the furthest ring the yard has reached, natural
 * plots of about 400 tiles round it, and in each ring of those at least what the guild land's ring of
 * that number holds of each thing that lies in the ground. Outposts and estates (section 10) are
 * other rules through the same function: what differs between them is a value here, not code there.
 */
import type { ItemName } from "@sequoia-leaf/factory";

/** The nine things that lie in the ground, as the factory names them: what a gatherer digs or gathers. */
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
   * has reached (owns, has cleared or is clearing), by their ids; the homestead for a new yard.
   */
  readonly stamp: { readonly reached: readonly string[] };
  /** A natural plot's tiles: about `about`, never fewer than `least`; and the most plots a land has, the stamp's with them. */
  readonly plots: { readonly about: number; readonly least: number; readonly most: number };
  /** How many times what the guild land's ring of the same number holds of each thing a ring of natural plots holds, at least. */
  readonly deposits: Readonly<Record<DepositName, number>>;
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
});

/** The home rule's version. */
export const HOME_VERSION = 1;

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
};

/** A home's rule, for a yard that has reached the plots of these ids (none for a new yard). */
export const homeRule = (reached: readonly string[] = []): SiteRule => ({
  version: HOME_VERSION,
  stamp: { reached },
  plots: { about: 400, least: 120, most: 250 },
  deposits: EVEN,
});

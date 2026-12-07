/**
 * Every second-kind site of the capital (`secondSites`) a share at a time, as `seconds.pins.ts` runs
 * them, a process for each share: `bun test/seconds-sites.ts <share> <shares>` (the site at place `k` in
 * their list is share `k % shares`'s). Each site's land is made
 * under the home rule of a new yard (a land that throws is said apart, by site) and held to every check
 * a home's land is (`checks.ts`); a site offered (`SOUND_SECONDS`), and with `SOUND_ALL` every site, is
 * held to them too for a yard reaching each ring of the guild land, second to fourth, that it holds.
 * The capital's stretches are baked into the repository's `.cache/plans` where they are not yet. Prints
 * one line of JSON: the lands that threw, each fault (an offered site's apart), how long each land
 * took and its plots, and the sites that passed at every ring tried.
 */
import { LAND, type Land, landOf } from "@sequoia-leaf/factory";
import { Held, type Parcel, readStretch, type Region, STARTER } from "@sequoia-leaf/land";
import { inRepo, keptRegion, keptStretch } from "@sequoia-leaf/land/cache";

import {
  COUNTRY_SEED,
  holds,
  homeRule,
  landParts,
  secondSites,
  secondStretches,
  type SiteGround,
  siteGround,
  SOUND_SECONDS,
  stampOn,
} from "../src/index.ts";
import {
  clearingFaults,
  depositFaults,
  firstFaults,
  shapeFaults,
  siteFaults,
  stampFaults,
  stepFaults,
} from "./checks.ts";

/** What one share found, by site. */
export interface SecondsFound {
  /** Every site of the share, made or not. */
  readonly seen: number[];
  readonly threw: string[];
  readonly faults: string[];
  /** Faults of an offered site, at any ring: there must be none. */
  readonly offered: string[];
  readonly times: number[];
  readonly plots: number[];
  /** Sites that passed every check at every ring tried. */
  readonly sound: number[];
}

/** The guild plots a yard reaching `ring` has reached, at most: every plot of the rings past the first up to it. */
const reachedTo = (ring: number): string[] => LAND.plots.filter((p) => p.ring >= 2 && p.ring <= ring).map((p) => p.id);

/** Every fault of the checks a home's land is held to, for a stamp out to `ring`. */
const faultsOf = (land: Land, g: SiteGround, ring: number): string[] => [
  ...shapeFaults(land),
  ...stampFaults(land),
  ...clearingFaults(land),
  ...depositFaults(land, ring),
  ...stepFaults(land, ring),
  ...firstFaults(land),
  ...siteFaults(land, g),
];

/** The country's region with the stretches round the capital laid (baked into the repository's `.cache/plans` where they are not yet), and the capital's second-kind sites in their order. */
export function capitalSeconds(): { region: Region; sites: Parcel[] } {
  const keeping = inRepo();
  const region = keptRegion(STARTER, COUNTRY_SEED, keeping, false);
  const capital = region.layout.towns[0];
  if (capital === undefined) throw new Error("The plan has no capital.");
  const held = new Held(region.land);
  for (const [i, j] of secondStretches(capital))
    if (region.layout.stretchPartKnown(i, j) === undefined)
      region.layout.addStretch(readStretch(keptStretch(STARTER, region, { i, j }, held, keeping)));
  return { region, sites: secondSites(region.layout, capital) };
}

/** The faults and figures of every second-kind site of the capital whose place in their list falls to `share` of `shares`. */
export function secondsSites(share: number, shares: number, all = false): SecondsFound {
  const { region, sites } = capitalSeconds();
  const found: SecondsFound = { seen: [], threw: [], faults: [], offered: [], times: [], plots: [], sound: [] };
  for (const [k, site] of sites.entries()) {
    if (k % shares !== share) continue;
    found.seen.push(site.n);
    const g = siteGround(region, site);
    if (stampOn(g, []) === null) {
      found.threw.push(`site ${site.n}: does not hold the homestead`);
      continue;
    }
    const offered = SOUND_SECONDS.has(site.n);
    const rings = offered || all ? [1, 2, 3, 4] : [1];
    let sound = true;
    for (const ring of rings) {
      const reached = ring === 1 ? [] : reachedTo(ring);
      if (ring > 1 && !holds(region, site, reached)) continue;
      const began = performance.now();
      try {
        const land = landOf(landParts(g, homeRule(reached)));
        if (ring === 1) {
          found.times.push(performance.now() - began);
          found.plots.push(land.plots.length);
        }
        const faults = faultsOf(land, g, ring).map((f) => `site ${site.n}, ring ${ring}: ${f}`);
        sound &&= faults.length === 0;
        (offered ? found.offered : found.faults).push(...faults);
      } catch (e) {
        sound = false;
        found.threw.push(`site ${site.n}, ring ${ring}: ${String(e)}`);
      }
    }
    if (sound && rings.length > 1) found.sound.push(site.n);
  }
  return found;
}

if (import.meta.main) {
  const [share = "0", shares = "1"] = process.argv.slice(2);
  process.stdout.write(JSON.stringify(secondsSites(Number(share), Number(shares), process.env.SOUND_ALL === "1")));
}

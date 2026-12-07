/**
 * Every second-kind site of the capital (`secondSites`) a share at a time, as `seconds.pins.ts` runs
 * them, a process for each share: `bun test/seconds-sites.ts <share> <shares>`. Each site's land is made
 * under the home rule of a new yard (a land that throws is said apart, by site) and held to every check
 * a home's land is (`checks.ts`). The capital's stretches are baked into the repository's `.cache/plans`
 * where they are not yet. Prints one line of JSON: the lands that threw, the checks' faults, how long
 * each land took, and its plots.
 */
import { landOf } from "@sequoia-leaf/factory";
import { Held, readStretch, STARTER } from "@sequoia-leaf/land";
import { inRepo, keptRegion, keptStretch } from "@sequoia-leaf/land/cache";

import { COUNTRY_SEED, homeRule, landParts, secondSites, secondStretches, siteGround, stampOn } from "../src/index.ts";
import {
  clearingFaults,
  depositFaults,
  firstFaults,
  shapeFaults,
  siteFaults,
  stampFaults,
  stepFaults,
} from "./checks.ts";

/** What one share found: each land that threw and each check's fault, by site; and each land's time and plots. */
export interface SecondsFound {
  readonly threw: string[];
  readonly faults: string[];
  readonly times: number[];
  readonly plots: number[];
}

/** The faults and figures of every second-kind site of the capital whose place in their list falls to `share` of `shares`. */
export function secondsSites(share: number, shares: number): SecondsFound {
  const keeping = inRepo();
  const region = keptRegion(STARTER, COUNTRY_SEED, keeping, false);
  const capital = region.layout.towns[0];
  if (capital === undefined) throw new Error("The plan has no capital.");
  const held = new Held(region.land);
  for (const [i, j] of secondStretches(capital))
    if (region.layout.stretchPartKnown(i, j) === undefined)
      region.layout.addStretch(readStretch(keptStretch(STARTER, region, { i, j }, held, keeping)));
  const found: SecondsFound = { threw: [], faults: [], times: [], plots: [] };
  for (const [k, site] of secondSites(region.layout, capital).entries()) {
    if (k % shares !== share) continue;
    const began = performance.now();
    const g = siteGround(region, site);
    if (stampOn(g, []) === null) {
      found.threw.push(`site ${site.n}: does not hold the homestead`);
      continue;
    }
    try {
      const land = landOf(landParts(g, homeRule()));
      found.times.push(performance.now() - began);
      found.plots.push(land.plots.length);
      const faults = [
        ...shapeFaults(land),
        ...stampFaults(land),
        ...clearingFaults(land),
        ...depositFaults(land, 1),
        ...stepFaults(land, 1),
        ...firstFaults(land),
        ...siteFaults(land, g),
      ];
      found.faults.push(...faults.map((f) => `site ${site.n}: ${f}`));
    } catch (e) {
      found.threw.push(`site ${site.n}: ${String(e)}`);
    }
  }
  return found;
}

if (import.meta.main) {
  const [share = "0", shares = "1"] = process.argv.slice(2);
  process.stdout.write(JSON.stringify(secondsSites(Number(share), Number(shares))));
}

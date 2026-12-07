/**
 * Every outpost site of the plan (every home site of every town but the capital, `outpostTown`) a share
 * at a time, as `outpost.pins.ts` runs them, a process for each share: `bun test/outpost-sites.ts
 * <share> <shares>`. Each site's land is made under its town's outpost rule and held to the home checks
 * that apply to a land with no stamp (`checks.ts`), its house standing on nine clear tiles of its first
 * plot with a bed of each of its town's two things within its power, and its natural plots holding its
 * town's two things `OUTPOST_SHARE` times what a home's are owed. Prints one line of JSON: the faults,
 * and how long each land took, how many times its share each thing came to, and how many plots each had.
 */
import { landOf } from "@sequoia-leaf/factory";
import { keptRegion, keptTown } from "@sequoia-leaf/land/cache";

import {
  COUNTRY_SEED,
  OUTPOST_HOUSE_BED,
  OUTPOST_SHARE,
  OUTPOST_THINGS,
  outpostRule,
  outpostTown,
  siteGround,
  siteLand,
  STARTER,
  TOWNS,
} from "../src/index.ts";
import { clearingFaults, houseBedFaults, houseFaults, richOf, shapeFaults, siteFaults } from "./checks.ts";

/** What one share found. */
export interface Found {
  readonly faults: string[];
  readonly times: number[];
  readonly rich: number[];
  readonly plots: number[];
}

/** The faults and figures of every outpost site whose place in the plan's list falls to `share` of `shares`. */
export function outpostSites(share: number, shares: number): Found {
  const region = keptRegion(STARTER, COUNTRY_SEED, undefined, true);
  const found: Found = { faults: [], times: [], rich: [], plots: [] };
  let k = 0;
  for (let town = 0; town < TOWNS; town++) {
    const kind = region.layout.towns[town]?.kind;
    const rule = kind === undefined || !outpostTown(town) ? null : outpostRule(kind);
    if (kind === undefined || rule === null) continue;
    const things = OUTPOST_THINGS[kind] ?? [];
    for (const { parcel: site } of keptTown(STARTER, region, town).cuts) {
      if (k++ % shares !== share) continue;
      const began = performance.now();
      const land = landOf(siteLand(region, site, rule));
      found.times.push(performance.now() - began);
      found.plots.push(land.plots.length);
      const held = richOf(land, things, OUTPOST_SHARE);
      found.rich.push(...held.times);
      const faults = [
        ...shapeFaults(land),
        ...clearingFaults(land),
        ...siteFaults(land, siteGround(region, site)),
        ...houseFaults(land),
        ...houseBedFaults(land, things, OUTPOST_HOUSE_BED),
        ...held.faults,
      ];
      found.faults.push(...faults.map((f) => `town ${town} (${kind}), site ${site.n}: ${f}`));
    }
  }
  return found;
}

if (import.meta.main) {
  const [share = "0", shares = "1"] = process.argv.slice(2);
  console.log(JSON.stringify(outpostSites(Number(share), Number(shares))));
}

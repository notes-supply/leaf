/**
 * Every home site's land, on the seed's plan: of the capital and of two other towns, town 24 (open
 * country with marsh and shallows) and town 39 (hills with bare rock, rock faces and sand), so every
 * ground of the seed is met. Each is held to every check of `checks.ts`, and how long each took is
 * said. The plan's base and the towns' parts are kept in the repository's `.cache/plans` (worked out
 * where they are not yet: the base about a minute, a town some seconds).
 */
import { describe, expect, test } from "bun:test";

import { landOf } from "@sequoia-leaf/factory";
import { keptRegion, keptTown } from "@sequoia-leaf/land/cache";

import { COUNTRY_SEED, GUILD_RINGS, homeRule, landParts, siteGround, stampOn, STARTER } from "../src/index.ts";
import { clearingFaults, depositFaults, owedOf, ringsOf, shapeFaults, siteFaults, stampFaults } from "./checks.ts";

const TOWNS = [0, 24, 39];
const REGION = keptRegion(STARTER, COUNTRY_SEED, undefined, true);

describe("every home site of the capital and towns 24 and 39", () => {
  test("holds the homestead, and its land is sound: the factory makes it, and it passes every check", async () => {
    const faults: string[] = [];
    const times: { ms: number; area: number }[] = [];
    const least = GUILD_RINGS.map(() => Infinity);
    const short = GUILD_RINGS.map(() => 0);
    let [plots, smallest, largestPlot, sites] = [0, Infinity, 0, 0];
    for (const town of TOWNS)
      for (const { parcel: site } of keptTown(STARTER, REGION, town).cuts) {
        const began = performance.now();
        const g = siteGround(REGION, site);
        if (stampOn(g, []) === null) {
          faults.push(`town ${town}, site ${site.n}: does not hold the homestead`);
          continue;
        }
        const land = landOf(landParts(g, homeRule()));
        times.push({ ms: performance.now() - began, area: site.area });
        const found = [
          ...shapeFaults(land),
          ...stampFaults(land),
          ...clearingFaults(land),
          ...depositFaults(land, 1),
          ...siteFaults(land, g),
        ];
        faults.push(...found.map((f) => `town ${town}, site ${site.n}: ${f}`));
        const { holds } = ringsOf(land);
        const owed = owedOf(land, 1);
        GUILD_RINGS.forEach((_, ring) => {
          const shares = (owed[ring] ?? []).map((v, k) => (v === 0 ? Infinity : (holds[ring]?.[k] ?? 0) / v));
          least[ring] = Math.min(least[ring] ?? Infinity, ...shares);
          if (shares.some((v) => v < 1)) short[ring] = (short[ring] ?? 0) + 1;
        });
        plots = Math.max(plots, land.plots.length);
        const natural = land.plots.filter((p) => p.ring >= 2).map((p) => p.tiles);
        [smallest, largestPlot] = [Math.min(smallest, ...natural), Math.max(largestPlot, ...natural)];
        sites++;
      }
    const ms = times.map((t) => t.ms).toSorted((a, b) => a - b);
    const largest = times.reduce((a, b) => (b.area > a.area ? b : a), times[0] ?? { ms: 0, area: 0 });
    console.log(
      `${sites} sites: at most ${plots} plots, natural plots of ${smallest} to ${largestPlot} tiles; ` +
        `a site's land in ${ms[ms.length >> 1]?.toFixed(0)} ms (median), ${ms.at(-1)?.toFixed(0)} ms at most, ` +
        `the largest site (${largest.area} tiles) ${largest.ms.toFixed(0)} ms; ` +
        `each ring's least share of the guild ring's, of any thing: ${least.map((v) => (v === Infinity ? "-" : v.toFixed(2))).join(", ")}; ` +
        `sites with a ring short of some thing, by ring: ${short.join(", ")}`,
    );
    if (process.env.FAULTS) await Bun.write(process.env.FAULTS, faults.join("\n"));
    expect(faults).toEqual([]);
  });
});

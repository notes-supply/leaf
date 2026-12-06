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

import { COUNTRY_SEED, DEPOSITS, homeRule, landParts, siteGround, stampOn, STARTER } from "../src/index.ts";
import {
  clearingFaults,
  depositFaults,
  firstFaults,
  placesOf,
  shapeFaults,
  siteFaults,
  stampFaults,
  stepFaults,
  thingsIn,
} from "./checks.ts";

const TOWNS = [0, 24, 39];
const median = (v: readonly number[]): number => v.toSorted((a, b) => a - b)[v.length >> 1] ?? 0;
/** A share of some homes' shares, at a place among them (0 the least, 0.5 the median), as a percentage. */
const share = (v: readonly number[], at: number): string =>
  `${Math.round(100 * (v.toSorted((a, b) => a - b)[Math.floor(at * (v.length - 1))] ?? 0))}%`;
const REGION = keptRegion(STARTER, COUNTRY_SEED, undefined, true);

describe("every home site of the capital and towns 24 and 39", () => {
  test("holds the homestead, and its land is sound: the factory makes it, and it passes every check", async () => {
    const faults: string[] = [];
    const times: { ms: number; area: number }[] = [];
    const rooms: number[] = [];
    const places: Record<string, number[]> = {};
    let crowded = 0;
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
          ...stepFaults(land, 1),
          ...firstFaults(land),
          ...siteFaults(land, g),
        ];
        faults.push(...found.map((f) => `town ${town}, site ${site.n}: ${f}`));
        const things = [...thingsIn(land).values()];
        rooms.push(things.filter((t) => t.size === 0).length / things.length);
        crowded += things.filter((t) => t.size > 2).length;
        for (const d of DEPOSITS) (places[d] ??= []).push(placesOf(land, d));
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
        `of a home's natural plots, those with nothing but deadfall to dig ${share(rooms, 0.5)} (the median home), ${share(rooms, 0)} at the least; ` +
        `plots holding more than two things besides deadfall ${crowded}; places of each thing in a home, the median and most: ` +
        DEPOSITS.map((d) => `${d} ${median(places[d] ?? [])}/${Math.max(...(places[d] ?? [0]))}`).join(", "),
    );
    if (process.env.FAULTS) await Bun.write(process.env.FAULTS, faults.join("\n"));
    expect(faults).toEqual([]);
  });
});

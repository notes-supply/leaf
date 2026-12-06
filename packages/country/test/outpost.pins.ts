/**
 * Every home site of six towns as an outpost (`outpostRule`, `docs/COUNTRY.md` 10): one town of each
 * kind that takes outposts and a second of hills (`tools/outposts.ts`). Each land is held to the home
 * checks that apply to a land with no stamp (its shape, clearings and names, `checks.ts`), its house
 * stands on nine clear tiles of its first plot, and its natural plots hold its town's two things
 * `OUTPOST_SHARE` times what a home's are owed on rings of the same number. How long each took, and how
 * many times its share each thing came to, are said.
 */
import { describe, expect, test } from "bun:test";

import { landOf } from "@sequoia-leaf/factory";
import { keptRegion, keptTown } from "@sequoia-leaf/land/cache";

import {
  COUNTRY_SEED,
  OUTPOST_SHARE,
  OUTPOST_THINGS,
  outpostRule,
  siteGround,
  siteLand,
  STARTER,
} from "../src/index.ts";
import { outpostTowns } from "../tools/outposts.ts";
import { clearingFaults, houseFaults, richOf, shapeFaults, siteFaults } from "./checks.ts";

const REGION = keptRegion(STARTER, COUNTRY_SEED, undefined, true);
const median = (v: readonly number[]): number => v.toSorted((a, b) => a - b)[v.length >> 1] ?? 0;

describe("every home site of six towns, as an outpost", () => {
  test("is sound, its house stands, and it holds four times a home's share of its town's two things", () => {
    const faults: string[] = [];
    const times: number[] = [];
    const rich: number[] = [];
    const plots: number[] = [];
    for (const { town, kind } of outpostTowns(REGION)) {
      const rule = outpostRule(kind);
      const things = OUTPOST_THINGS[kind] ?? [];
      if (rule === null) throw new Error(`town ${town} takes no outposts`);
      for (const { parcel: site } of keptTown(STARTER, REGION, town).cuts) {
        const began = performance.now();
        const land = landOf(siteLand(REGION, site, rule));
        times.push(performance.now() - began);
        plots.push(land.plots.length);
        const held = richOf(land, things, OUTPOST_SHARE);
        rich.push(...held.times);
        const found = [
          ...shapeFaults(land),
          ...clearingFaults(land),
          ...siteFaults(land, siteGround(REGION, site)),
          ...houseFaults(land),
          ...held.faults,
        ];
        faults.push(...found.map((f) => `town ${town} (${kind}), site ${site.n}: ${f}`));
      }
    }
    console.log(
      `${times.length} outposts: a land in ${median(times).toFixed(0)} ms (median), ${Math.max(...times).toFixed(0)} ms at most; ` +
        `${Math.min(...plots)} to ${Math.max(...plots)} plots; each of the two things ${Math.min(...rich).toFixed(1)} to ` +
        `${Math.max(...rich).toFixed(1)} times what a home is owed (median ${median(rich).toFixed(1)})`,
    );
    expect(faults).toEqual([]);
  });
});

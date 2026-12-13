import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import * as F from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { readWorld } from "@sequoia-leaf/world";

import { worldGround } from "../src/world/land.ts";

export const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
export const ground = worldGround(world.size);
export const homes = world.sites.flatMap((site, place) => (site.kind === "home" ? [{ site, place }] : []));
/** `n` home sites spread from the smallest yard box to the largest. */
function spread(n: number): typeof homes {
  const bySize = homes.toSorted((a, b) => a.site.yard.w * a.site.yard.h - b.site.yard.w * b.site.yard.h);
  const picked = Array.from({ length: n }, (_, k) => bySize[Math.floor((k * (bySize.length - 1)) / (n - 1))]);
  return [...new Set(picked)].filter((h) => h !== undefined);
}
// The home sites the tests lay yards on: 12 of them; every one with FITS_ALL=1, for whoever changes the generator.
export const sampled = process.env["FITS_ALL"] === "1" ? homes : spread(12);
// Where the take is asked of six yards in turn, 8 of them: the generator is tried on each site a yard fits.
export const agreeing = sampled === homes ? homes : spread(8);
/** How long a test that lays yards on them may take. */
export const LIMIT = sampled === homes ? 600_000 : 30_000;

/**
 * Sets of guild plots the 45 yards copied from production had reached (the rehearsal's, `rehearse-open.ts`): the guild's
 * own plot names, nothing of any member's yard.
 */
export const SIZES = [
  { reached: "" },
  { reached: "ridge workings" },
  { reached: "ferns narrows ridge stand weir workings" },
  { reached: "farbank ferns ironhill stand weir workings" },
  {
    reached:
      "acre blackbank darkwood farbank ferns flats highridge ironhill marl mere narrows reeds ridge rim scree spring stand weir windbreak workings",
  },
  {
    reached:
      "acre blackbank burn colliers crater darkwood deepwood dunes farbank ferns flats glasswood greatmere heath highridge ironhill marl mere narrows pan quartz reeds ridge rim scree shallows skyfall stand tarn weir workings",
  },
] as const;

/** A built yard on the guild land that has reached the homestead's plots and these: what it holds, nothing else of a yard. */
export function reaching(reached: string): F.Yard {
  const y = staged("small");
  const ids = new Set([...F.reachedPlots(y), ...reached.split(" ")]);
  y.plots = y.land.plots.flatMap((p, k) => (ids.has(p.id) && F.isPlot(k) ? [k] : []));
  return y;
}

/** A built yard on the guild land that has reached the guild's plots in their order until it holds `n`, or all of them. */
export function reachingFirst(n: number): F.Yard {
  const y = staged("small");
  const ids = F.LAND.plots.map((p) => p.id);
  for (let k = 0; k <= ids.length; k++) {
    const want = new Set([...F.reachedPlots(staged("small")), ...ids.slice(0, k)]);
    y.plots = y.land.plots.flatMap((p, i) => (want.has(p.id) && F.isPlot(i) ? [i] : []));
    if (F.reachedPlots(y).length >= n) break;
  }
  return y;
}

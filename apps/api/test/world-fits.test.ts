import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { fits, yardNeeds } from "@sequoia-leaf/country";
import * as F from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { readWorld } from "@sequoia-leaf/world";

import { placing, worldGround } from "../src/world/land.ts";

const world = readWorld(
  readFileSync(fileURLToPath(import.meta.resolve("@sequoia-leaf/world/data/world.json")), "utf8"),
);
const ground = worldGround(world.size);
const homes = world.sites.flatMap((site, place) => (site.kind === "home" ? [{ site, place }] : []));

/**
 * The stamp sizes the 45 yards copied from production need today (the rehearsal's, `rehearse-open.ts`), each as a set of
 * guild plots a yard has reached that makes it: sizes and the guild's own plot names, nothing of any member's yard.
 */
const SIZES = [
  { w: 56, h: 44, reached: "" },
  { w: 56, h: 68, reached: "ridge workings" },
  { w: 72, h: 68, reached: "ferns narrows ridge stand weir workings" },
  { w: 88, h: 68, reached: "farbank ferns ironhill stand weir workings" },
  {
    w: 104,
    h: 80,
    reached:
      "acre blackbank darkwood farbank ferns flats highridge ironhill marl mere narrows reeds ridge rim scree spring stand weir windbreak workings",
  },
  {
    w: 120,
    h: 92,
    reached:
      "acre blackbank burn colliers crater darkwood deepwood dunes farbank ferns flats glasswood greatmere heath highridge ironhill marl mere narrows pan quartz reeds ridge rim scree shallows skyfall stand tarn weir workings",
  },
] as const;

/** A built yard on the guild land that has reached the homestead's plots and these: what it holds, nothing else of a yard. */
function reaching(reached: string): F.Yard {
  const y = staged("small");
  const ids = new Set([...F.reachedPlots(y), ...reached.split(" ")]);
  y.plots = y.land.plots.flatMap((p, k) => (ids.has(p.id) && F.isPlot(k) ? [k] : []));
  return y;
}

describe("a home site holds a yard (`fits`)", () => {
  it("by its yard box against the stamp each of today's yards needs", () => {
    expect(SIZES.map((s) => yardNeeds(reaching(s.reached)))).toEqual(SIZES.map(({ w, h }) => ({ w, h })));
    expect(yardNeeds(null)).toEqual({ w: 56, h: 44 });
    expect(homes.every(({ site }) => fits(site, yardNeeds(null)))).toBe(true);
  });

  // The take answers `too_small` exactly where `fits` says no, and everywhere it says yes makes the site's land and sets the
  // yard on it: a site whose box holds the stamp but whose land maker refuses it would break the contract the page relies on.
  for (const size of SIZES)
    it(`agrees with the take on every home site for a yard that needs ${size.w} by ${size.h}`, () => {
      const y = reaching(size.reached);
      const text = F.encode(y);
      const need = yardNeeds(y);
      const apart = homes.flatMap(({ site, place }) => {
        const took = placing(ground, site, place, text, new Map());
        const said = "refused" in took ? took.refused : "placed";
        return said === (fits(site, need) ? "placed" : "too_small") ? [] : [{ site: site.id, said }];
      });
      expect(apart).toEqual([]);
    }, 120_000);
});

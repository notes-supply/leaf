import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { fits, suggestedHome, yardNeeds } from "@sequoia-leaf/country";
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

/** A built yard on the guild land that has reached the guild's plots in their order until it holds `n`, or all of them. */
function reachingFirst(n: number): F.Yard {
  const y = staged("small");
  const ids = F.LAND.plots.map((p) => p.id);
  for (let k = 0; k <= ids.length; k++) {
    const want = new Set([...F.reachedPlots(staged("small")), ...ids.slice(0, k)]);
    y.plots = y.land.plots.flatMap((p, i) => (want.has(p.id) && F.isPlot(i) ? [i] : []));
    if (F.reachedPlots(y).length >= n) break;
  }
  return y;
}

describe("the largest yards (12-10: three members' needed more than any site had)", () => {
  // As production's three that fitted no site reached 47, 54 and 65 plots; then every guild plot, the most any can reach.
  for (const n of [47, 54, 65, F.LAND.plots.length])
    it(`houses a yard of ${n} guild plots: suggested a home, and set on it by the take`, () => {
      const y = reachingFirst(n);
      expect(F.reachedPlots(y).length).toBe(n);
      const site = suggestedHome(world, yardNeeds(y), () => false) ?? expect.unreachable(`a home for ${n} plots`);
      const took = placing(ground, site, world.sites.indexOf(site), F.encode(y), new Map());
      expect("refused" in took ? took.refused : "placed").toBe("placed");
    }, 120_000);

  it("sets the whole guild land on every site that holds it: none refuses it no_room", () => {
    const y = reachingFirst(F.LAND.plots.length);
    const [text, need] = [F.encode(y), yardNeeds(y)];
    const holding = homes.filter(({ site }) => fits(site, need));
    expect(holding.length).toBeGreaterThanOrEqual(12);
    const refused = holding.flatMap(({ site, place }) => {
      const took = placing(ground, site, place, text, new Map());
      return "refused" in took ? [{ site: site.id, refused: took.refused }] : [];
    });
    expect(refused).toEqual([]);
  }, 300_000);
});

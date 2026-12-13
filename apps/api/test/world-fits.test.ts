import { describe, expect, it } from "bun:test";

import { fits, roomy, yardNeeds } from "@sequoia-leaf/country";
import * as F from "@sequoia-leaf/factory";

import { placing } from "../src/world/land.ts";
import { agreeing, ground, homes, LIMIT, reaching, SIZES } from "./world-fit-sites.ts";

describe("a home site holds a yard (`fits`)", () => {
  it("by its box against what a yard must have, what it built with its clearance; with room, all the land it owns too", () => {
    const needs = SIZES.map((s) => yardNeeds(reaching(s.reached)).room);
    // More land owned, never a smaller room.
    expect(needs.every((n, k) => k === 0 || n.w * n.h >= (needs[k - 1]?.w ?? 0) * (needs[k - 1]?.h ?? 0))).toBe(true);
    expect(yardNeeds(null)).toEqual({ w: 56, h: 44, room: { w: 56, h: 44 } });
    expect(homes.every(({ site }) => fits(site, yardNeeds(null)))).toBe(true);
  });

  // The take answers `too_small` exactly where `fits` says no. Where the site's yard box holds the yard with room (`roomy`)
  // it makes the site's land and sets the yard on it; elsewhere that fits, the generator lays it or says why not.
  for (const size of SIZES)
    it(
      `agrees with the take on every home site for a yard that reached ${size.reached.split(" ").length} plots past the homestead`,
      () => {
        const y = reaching(size.reached);
        const text = F.encode(y);
        const need = yardNeeds(y);
        // Where it has room, laid; or, all or held (12-11, the lead), refused for want of room for the plots it could buy,
        // each of which is carried whole or not at all.
        const whole = /could buy/;
        const apart = agreeing.flatMap(({ site, place }) => {
          const took = placing(ground, site, place, text, new Map());
          const said = "refused" in took ? took.refused : "placed";
          const room = roomy(site, need.room);
          const held = "refused" in took && took.refused === "no_room" && (!room || whole.test(took.why));
          return said === (fits(site, need) ? "placed" : "too_small") || (fits(site, need) && held)
            ? []
            : [{ site: site.id, said }];
        });
        expect(apart).toEqual([]);
      },
      LIMIT,
    );
});

describe("a fresh claim's plots (Astra 12-12: site 103's Tar Pits could not be worked once bought)", () => {
  it("lays each thing in a plot where a gatherer can work it once the plot is bought", () => {
    const at = homes.find((h) => String(h.site.id) === "103");
    if (at === undefined) throw new Error("no site 103");
    const z = placing(ground, at.site, at.place, F.encode(F.create({ seed: 68117 })), new Map());
    if ("refused" in z) throw new Error(z.why);
    const land = F.landFromRecord(z.record.body, z.record.id);
    const y = land === null ? null : F.decode(z.text, new Map([[z.record.id, land]]));
    if (y === null) throw new Error("did not decode");
    const tar = y.land.plots.find((p) => p.id === "tar-pits");
    expect(
      tar && Array.from(y.land.plot.keys()).some((i) => y.land.plot[i] === tar.plot && y.land.deposit[i] !== F.NONE),
    ).toBe(true);
    expect(F.unworkedPlots(y).map((p) => y.land.plots[p]?.id)).toEqual([]);
  });
});

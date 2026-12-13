import { describe, expect, it } from "bun:test";

import { fits, suggestedHome, yardNeeds } from "@sequoia-leaf/country";
import { yardLays } from "@sequoia-leaf/country/world";
import * as F from "@sequoia-leaf/factory";

import { houseFor, placing, relaid } from "../src/world/land.ts";
import { ground, homes, LIMIT, reaching, reachingFirst, sampled, SIZES, world } from "./world-fit-sites.ts";

describe("the largest yards (12-10: three members' needed more than any site had)", () => {
  // As production's three that fitted no site reached 47, 54 and 65 plots; then every guild plot, the most any can reach.
  for (const n of [47, 54, 65, F.LAND.plots.length])
    it(
      `houses a yard of ${n} guild plots as the sweep does: a home suggested that holds it all, or its own ground`,
      () => {
        const y = reachingFirst(n);
        expect(F.reachedPlots(y).length).toBe(n);
        expect(suggestedHome(world, yardNeeds(y), () => false)).toBeDefined();
        const text = F.encode(y);
        const homeAt = (site: (typeof world.sites)[number]) => ({ ground, site, place: world.sites.indexOf(site) });
        const housed = houseFor(world, homeAt, text, new Map(), () => false);
        const laid = housed?.laid ?? relaid(null, text, new Map());
        expect("refused" in laid ? laid.refused : "placed").toBe("placed");
      },
      LIMIT,
    );

  it(
    "has somewhere to set the whole guild land: sites take it (12 of all of them), those that refuse it said",
    () => {
      const y = reachingFirst(F.LAND.plots.length);
      const [text, need] = [F.encode(y), yardNeeds(y)];
      const holding = sampled.filter(({ site }) => fits(site, need));
      const refused = holding.flatMap(({ site, place }) => {
        const took = placing(ground, site, place, text, new Map());
        return "refused" in took ? [`${site.id}: ${took.why}`] : [];
      });
      if (refused.length > 0) console.log(`the whole guild land refused on ${refused.join("; ")}`);
      expect(holding.length - refused.length).toBeGreaterThanOrEqual(sampled === homes ? 12 : 1);
    },
    LIMIT,
  );
});

describe("a home's card asks the generator (whether a yard lays where `fits` lets it)", () => {
  // A yard of 20 guild plots past the homestead: the move refuses it on 11 of the 24 sites its box fits, 1 among them, and
  // lays it on 174. With FITS_ALL=1, the whole guild land too: refused on 193, laid on 201.
  const cases = [
    { yard: () => reaching(SIZES[4].reached), refused: "1", laid: "174" },
    ...(sampled === homes ? [{ yard: () => reachingFirst(F.LAND.plots.length), refused: "193", laid: "201" }] : []),
  ];
  it(
    "answers as the move does, on a site whose land refuses the yard and on one that lays it",
    () => {
      for (const { yard, refused, laid } of cases) {
        const y = yard();
        const text = F.encode(y);
        const answers = [refused, laid].map((id) => {
          const at = homes.find((h) => String(h.site.id) === id);
          if (at === undefined) throw new Error(`no site ${id}`);
          const took = placing(ground, at.site, at.place, text, new Map());
          return { site: id, card: yardLays(ground, at.site, at.place, y), move: "refused" in took ? took.why : null };
        });
        expect(answers.map((a) => a.card)).toEqual(answers.map((a) => a.move));
        expect(answers.map((a) => a.card === null)).toEqual([false, true]);
      }
    },
    LIMIT,
  );
});

describe("the largest yards can move home (12-12: a tester's yard fitted no free home by its box)", () => {
  it(
    "a yard of the whole guild land, laid on a home by the sweep, is offered another estate that the move lays",
    () => {
      const at = (id: string) => {
        const h = homes.find((k) => String(k.site.id) === id);
        if (h === undefined) throw new Error(`no site ${id}`);
        return h;
      };
      const home = at("188");
      const swept = relaid({ ground, ...home }, F.encode(reachingFirst(F.LAND.plots.length)), new Map());
      if ("refused" in swept) throw new Error(swept.why);
      const land = F.landFromRecord(swept.record.body, swept.record.id);
      const y = land === null ? null : F.decode(swept.text, new Map([[swept.record.id, land]]));
      if (y === null) throw new Error("the swept yard does not read");
      const there = at("189");
      const took = placing(
        ground,
        there.site,
        there.place,
        swept.text,
        new Map([[swept.record.id, swept.record.body]]),
      );
      // The card offers it (`fits`), its check lays it (`yardLays`), and the move does.
      expect([
        fits(there.site, yardNeeds(y)),
        yardLays(ground, there.site, there.place, y),
        "refused" in took ? took.why : null,
      ]).toEqual([true, null, null]);
    },
    LIMIT,
  );
});

/**
 * A take given a site's natural land in place of making it (`naturalTaking`) puts the yard on the
 * very ground its making would: pinned here, site by site, on the test country. A home site's land
 * under the home rule for a yard within the first ring, whatever of the first ring it has reached, is
 * the same text as with nothing reached (the natural land); and the records Leaf keeps as natural
 * lands (`NaturalLands`) are the texts a take makes: a home site's for a new yard, an outpost site's
 * under its town's outpost rule.
 */
import { describe, expect, it } from "bun:test";

import * as F from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { Effect } from "effect";

import { NaturalLands } from "../src/country/natural.ts";
import { SiteWork } from "../src/country/site-work.ts";
import { LandRecords } from "../src/play/lands.ts";
import { countryLeaves } from "./country-leaf.ts";
import { OUTPOST, OUTPOST2, SITES, testRegion } from "./country-sites.ts";
import { until } from "./waits.ts";

const { leafWith } = countryLeaves();
const work = () => new SiteWork({ open: testRegion, part: () => null }, () => true);

/** A site's land as a take makes it, for a yard that has reached these plots: its text. */
const takenText = (w: SiteWork, site: number, reached: readonly string[]): string => {
  const made = w.land(site, reached);
  if (!("text" in made)) throw new Error(`site ${site}: ${JSON.stringify(made)}`);
  return made.text;
};

/** The first ring's plots, by id: what a yard within it may have reached. */
const FIRST = F.LAND.plots.filter((p) => p.ring <= 1).map((p) => p.id);
/** Reaches within the first ring: none, all of it, each plot alone, a new yard's and a staged small yard's. */
const REACHES: readonly (readonly string[])[] = [
  [],
  FIRST,
  ...FIRST.map((id) => [id]),
  F.reachedPlots(F.create({ seed: 7 })),
  F.reachedPlots(staged("small")),
];

describe("a site's natural land is the land a take makes", () => {
  it("for every capital home site, under the home rule, whatever of the first ring a yard has reached", () => {
    const w = work();
    for (const reached of REACHES) expect(reached.every((id) => FIRST.includes(id))).toBe(true);
    for (const { n } of SITES) {
      const natural = takenText(w, n, []);
      for (const reached of REACHES) expect(takenText(w, n, reached) === natural).toBe(true);
    }
  });

  it("as Leaf keeps them: each home site's natural record a new yard's take, each outpost site's its outpost land", async () => {
    const l = leafWith(true);
    const asked = await Promise.all(
      [0, OUTPOST().town].map((town) => l.settled("alice", "GET", `/v1/game/country/towns/${town}/lands`)),
    );
    expect(asked.map((r) => r.status)).toEqual([200, 200]);
    const sites = [...SITES.map((s) => s.n), OUTPOST().n, OUTPOST2().n];
    const natural = (n: number) => l.leaf.run(NaturalLands.use((lands) => Effect.succeed(lands.site(n))));
    await until(
      async () => (await Promise.all(sites.map(natural))).every((s) => s !== undefined),
      "every natural land",
    );
    const textOf = async (n: number): Promise<string> => {
      const id = (await natural(n))?.id ?? "";
      const named = await l.leaf.run(LandRecords.use((r) => r.named([id])));
      return ("records" in named ? named.records.get(id) : undefined) ?? "";
    };
    const w = work();
    const newYard = F.reachedPlots(F.create({ seed: 7 }));
    const homes = await Promise.all(SITES.map(async ({ n }) => (await textOf(n)) === takenText(w, n, newYard)));
    expect(homes.every(Boolean)).toBe(true);
    const outposts = await Promise.all(
      [OUTPOST().n, OUTPOST2().n].map(async (n) => {
        const made = w.outpostLand(n);
        return "text" in made && (await textOf(n)) === made.text;
      }),
    );
    expect(outposts).toEqual([true, true]);
  });
});

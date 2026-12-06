/**
 * The land the chooser shows for a site is the land Leaf makes when the site is taken: the same
 * `siteLand` under the same rule, for the plots the yard holds anything of, written as the same land
 * record, named by the same SHA-256 (Leaf's `landId`: `apps/api/src/play/lands.ts`, and the server's
 * `SiteWork.land`: `landText(siteLand(region, site, homeRule(reachedPlots(yard))))`). On a country made
 * by hand in about a second: seed 15, its towns placed, and one round home site of the capital on
 * open ground.
 */
import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";

import { homeRule, siteLand } from "@sequoia-leaf/country";
import { FACTORY, LAND, landText, NONE, placeOn, play, reachedPlots } from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { openRegion, placeTowns, type Region, STARTER } from "@sequoia-leaf/land";

import { site } from "../../test/country.ts";
import { liesIn, previewOf, Previews, recordId, staysWhy, wayFrom } from "./land.ts";

/** A round site of 150 by 120 tiles on open ground north of the capital's square, its area the tiles it holds. */
const ROUND = site(32200, 32600, 150, 120);
const A = { parcel: { ...ROUND.parcel, area: ROUND.outline.tiles }, outline: ROUND.outline };
const country: { region: Region | null } = { region: null };
function region(): Region {
  if (country.region !== null) return country.region;
  const r = openRegion(STARTER, 15, { base: (land) => ({ towns: placeTowns(land), roads: [] }), works: false });
  r.layout.addTown({ town: 0, lanes: [], cuts: [A] });
  country.region = r;
  return r;
}

/** What Leaf keeps for a yard taking the site: its record's text, and the record's id. */
function leafMakes(yard: ReturnType<typeof staged> | null): { text: string; id: string } {
  const reached = yard === null ? [] : reachedPlots(yard);
  const text = landText(siteLand(region(), A.parcel, homeRule(reached)));
  return { text, id: createHash("sha256").update(text).digest("hex") };
}

/** A yard that has reached the first ring, and the land shown for it on the site: made once for the tests below. */
const YARD = staged("large");
const made: { shown: ReturnType<typeof previewOf> | undefined } = { shown: undefined };
const shownForYard = (): ReturnType<typeof previewOf> => {
  made.shown ??= previewOf(region(), A.parcel, YARD);
  return made.shown;
};

describe("the land shown for a site", () => {
  test("is the record Leaf makes for the yard, byte for byte, with the same id", async () => {
    const shown = shownForYard();
    const leaf = leafMakes(YARD);
    expect(shown?.text).toBe(leaf.text);
    expect(await recordId(shown?.text ?? "")).toBe(leaf.id);
  });

  test("for a player with no yard yet, the land a new yard there would have", async () => {
    const shown = previewOf(region(), A.parcel, null);
    const leaf = leafMakes(null);
    expect(shown?.text).toBe(leaf.text);
    expect(shown?.yours).toBe(0);
  });

  test("has the yard placed as Leaf places it: the same plots, its pieces where they stood", () => {
    const shown = shownForYard();
    const placed = placeOn(staged("large"), shown?.land ?? YARD.land);
    if ("refused" in placed || shown === null || shown === undefined) throw new Error("not placed");
    expect(FACTORY.encode(shown.yard)).toBe(FACTORY.encode(placed.yard));
    expect(shown.yours).toBe(YARD.plots.length);
    expect(shown.plots).toBe(shown.land.plots.length);
  });

  test("says what lies in the plots that are not the yard's, and which way from its depot", () => {
    const shown = shownForYard();
    if (shown === null || shown === undefined) throw new Error("no land");
    expect(shown.lies.length).toBeGreaterThan(0);
    expect(shown.lies).toEqual(liesIn(shown.yard));
    for (const l of shown.lies) expect(l.plots).toBeGreaterThan(0);
  });
});

test("a yard in its home that holds land of its site's own stays: the page says so as Leaf does", () => {
  const shown = shownForYard();
  if (shown === null || shown === undefined) throw new Error("no land");
  expect(staysWhy(shown.yard)).toBeNull();
  const own = shown.land.plots.find((p) => !LAND.plots.some((g) => g.id === p.id));
  if (own === undefined) throw new Error("no plot of the site's own");
  shown.yard.plots.push(own.plot);
  expect(staysWhy(shown.yard)).toBe(`Your yard has ${own.name}, one of this site's own plots, so it stays here.`);
  shown.yard.plots.pop();
});

test("a land asked for and let go of (the chooser closed before it was made) is made when asked for again", async () => {
  const previews = new Previews(() => YARD);
  const first = scope().child();
  previews.make(A.parcel, region(), first, () => undefined);
  first.close();
  const second = scope().child();
  const ready = new Promise<void>((done) => previews.make(A.parcel, region(), second, done));
  await ready;
  expect(previews.of(A.parcel.n)?.text).toBe(leafMakes(YARD).text);
  second.close();
});

test("a yard changed since a site's land was shown (a piece taken up) is shown again as it is now, on the same land", async () => {
  const yard = staged("large");
  const previews = new Previews(() => yard);
  const life = scope().child();
  await new Promise<void>((done) => previews.make(A.parcel, region(), life, done));
  const before = previews.of(A.parcel.n);
  if (!before) throw new Error("no land");
  const beforeYard = FACTORY.encode(before.yard);
  // The first piece the rules let the player take up (not the depot); the plots reached stay the same.
  const took = yard.kind.some((k, i) => {
    if (k === NONE) return false;
    const spot = { x: i % yard.land.w, y: Math.floor(i / yard.land.w) };
    return !("refused" in play(yard, { do: "remove", ...spot, tick: yard.tick, id: "taken-up" }));
  });
  if (!took) throw new Error("nothing to take up");
  const after = previews.of(A.parcel.n);
  const placed = placeOn(yard, before.land);
  if (!after || "refused" in placed) throw new Error("not placed");
  // The land is the one made; the yard on it, and so its picture (made once a land shown), are made again.
  expect(after.land).toBe(before.land);
  expect(FACTORY.encode(after.yard)).not.toBe(beforeYard);
  expect(FACTORY.encode(after.yard)).toBe(FACTORY.encode(placed.yard));
  life.close();
});

test("which way a place lies from the depot, in words", () => {
  expect(wayFrom([100, 100], 200, 100)).toBe("to the east");
  expect(wayFrom([100, 100], 100, 0)).toBe("to the north");
  expect(wayFrom([100, 100], 30, 170)).toBe("to the south-west");
  expect(wayFrom([100, 100], 110, 105)).toBe("near your yard");
});

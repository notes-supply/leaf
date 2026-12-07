/**
 * A town's sites as the chooser tells of them, on a town made by hand: their numbers by the way to
 * the square, who is next door, the water by them and the wood in them; the map's marks from a list
 * of sites and claims, with why a site cannot hold a yard; the suggestions; and "near a friend".
 */
import { describe, expect, test } from "bun:test";

import { LAND } from "@sequoia-leaf/factory";
import { Outline, type Parcel } from "@sequoia-leaf/land";

import { landWords } from "./panel.ts";
import { marksOf, reachBox, type SiteFacts, townFacts, type TownMap, whyNot } from "./sites.ts";
import { nearFriend, suggest } from "./suggest.ts";
import { shownSites } from "./town.ts";

/** A site filling its box, `road` tiles from the square by lane. */
function site(n: number, x: number, y: number, w: number, h: number, road: number): Parcel {
  return {
    n,
    kind: "home",
    town: 0,
    x,
    y,
    w,
    h,
    cut: { x: x + w / 2, y: y + h / 2 },
    gate: { x: x + w / 2, y },
    way: [{ on: "lane", id: 0, length: road }],
    area: w * h,
    hash: 0,
  };
}

/**
 * Two rows of four sites, 100 by 80 tiles, a lane of 20 between each and the next; the square to the
 * west. Site 104 is the largest (it is wider); the map has water east of site 108 and wood over 103.
 */
const SITES: Parcel[] = [
  site(101, 0, 0, 100, 80, 100),
  site(102, 120, 0, 100, 80, 200),
  site(103, 240, 0, 100, 80, 300),
  site(104, 360, 0, 140, 80, 400),
  site(105, 0, 100, 100, 80, 150),
  site(106, 120, 100, 100, 80, 250),
  site(107, 240, 100, 100, 80, 350),
  site(108, 360, 100, 100, 80, 450),
];
const outline = (p: Parcel): Outline =>
  new Outline(p.w, p.h, Array.from({ length: p.h }, (_, r) => [r, 0, p.w]).flat());
const SQUARE = { x: -200, y: 90 };

/** A map of the town, 16 tiles a texel from (0, 0): water east of site 108, wood over site 103. */
function townMap(): TownMap {
  const side = 40;
  const texels = new Uint8Array(side * side);
  for (let j = 7; j < 11; j++) for (let i = 29; i < 31; i++) texels[j * side + i] = 2;
  for (let j = 0; j < 5; j++) for (let i = 15; i < 21; i++) texels[j * side + i] = 1;
  return { texels, shape: { side, tiles: 16, x0: 0, y0: 0 } };
}

const FACTS = townFacts(SITES, outline, SQUARE, townMap());
/** A site's facts by its number in the town, or by its id. */
function find(is: (f: SiteFacts) => boolean): SiteFacts {
  const f = FACTS.find(is);
  if (f === undefined) throw new Error("no such site");
  return f;
}
const byNumber = (n: number): SiteFacts => find((f) => f.number === n);
const bySite = (s: number): SiteFacts => find((f) => f.site === s);

describe("what the plan says of each site", () => {
  test("numbered from 1 by the way to the square, the nearest first", () => {
    expect(FACTS.map((f) => [f.number, f.site, f.road])).toEqual([
      [1, 101, 100],
      [2, 105, 150],
      [3, 102, 200],
      [4, 106, 250],
      [5, 103, 300],
      [6, 107, 350],
      [7, 104, 400],
      [8, 108, 450],
    ]);
  });

  test("next door: the sites across a lane, the nearest first", () => {
    expect(bySite(101).next).toEqual([105, 102, 106]);
    expect(bySite(108).next).toEqual([104, 107, 103]);
  });

  test("water by a site, and wood in it, from the town's map", () => {
    expect(bySite(108).water).toBeGreaterThan(0);
    expect(bySite(101).water).toBe(0);
    expect(bySite(103).wood).toBeGreaterThan(0.5);
    expect(bySite(106).wood).toBe(0);
  });
});

describe("the map's marks", () => {
  const box = reachBox([]);
  const choices = SITES.map((p) => ({
    site: p.n,
    kind: "home" as const,
    free: p.n !== 102 && p.n !== 104,
    holds: p.n !== 107,
    yours: p.n === 104,
  }));

  test("free, somebody's with their name, unable to hold the yard and why, or still being worked out", () => {
    const marks = marksOf(FACTS, choices, [{ site: 102, name: "Quillon" }], box);
    expect(marks.get(101)).toEqual({ is: "free" });
    expect(marks.get(102)).toEqual({ is: "taken", name: "Quillon" });
    expect(marks.get(107)).toEqual({ is: "cannot", why: "This site's shape leaves no room for your yard." });
    expect(marks.get(104)).toEqual({ is: "yours" });
    const coming = marksOf(FACTS, null, [{ site: 102, name: "Quillon" }], box);
    expect([coming.get(101), coming.get(102)]).toEqual([{ is: "coming" }, { is: "taken", name: "Quillon" }]);
  });

  test("a site Leaf says is taken is somebody's though the claims have not come", () => {
    expect(marksOf(FACTS, choices, [], box).get(102)).toEqual({ is: "taken", name: null });
  });

  test("why a site cannot hold a yard: its width, its length, or its shape", () => {
    const third = reachBox(LAND.plots.filter((p) => p.ring <= 3).map((p) => p.id));
    expect(third).toEqual({ w: 112, h: 84 });
    expect(whyNot({ w: 100, h: 200 }, third)).toBe("Your yard is too wide for this site, east to west.");
    expect(whyNot({ w: 200, h: 90 }, third)).toBe("Your yard is too long for this site, north to south.");
    expect(whyNot({ w: 200, h: 200 }, third)).toBe("This site's shape leaves no room for your yard.");
    expect(reachBox([])).toEqual({ w: 48, h: 36 });
  });
});

describe("the larger sites Leaf offers a yard that few home sites hold", () => {
  /** A second-kind site of 400 by 300 tiles further out, as the plan cuts one round the capital. */
  const LARGER: Parcel = { ...site(201, 600, 300, 400, 300, 0), kind: "second", town: -1, way: [] };
  /** Every home site taken or too small but one, and the larger site free: Leaf lists it, as it does under 20 home sites. */
  const choices = [
    ...SITES.map((p) => ({ site: p.n, kind: "home" as const, free: p.n === 101, holds: p.n === 101, yours: false })),
    { site: LARGER.n, kind: "second" as const, free: true, holds: true, yours: false },
  ];
  const known = (n: number): Parcel | undefined => (n === LARGER.n ? LARGER : undefined);

  test("are among the sites shown, beside the town's home sites", () => {
    expect(shownSites(SITES, choices, known).map((p) => p.n)).toEqual([...SITES.map((p) => p.n), LARGER.n]);
    expect(shownSites(SITES, null, known)).toEqual(SITES);
  });

  test("are marked free, told apart as larger, and suggested by name of what they are", () => {
    const all = shownSites(SITES, choices, known);
    const facts = townFacts(all, outline, SQUARE, townMap());
    const larger = facts.find((f) => f.site === LARGER.n);
    expect(larger?.larger).toBe(true);
    expect(facts.find((f) => f.site === 101)?.larger).toBe(false);
    const marks = marksOf(facts, choices, [], reachBox([]));
    expect(marks.get(LARGER.n)).toEqual({ is: "free" });
    expect(suggest(facts, marks).map((g) => [g.why, g.site.site])).toContainEqual(["A larger site", LARGER.n]);
  });
});

describe("what a site is called and how its land is said", () => {
  test("its name where the town's map gave names, else its number", () => {
    const named = townFacts(SITES, outline, SQUARE, townMap(), new Map([[101, "Heron Bank"]]));
    expect(named.find((f) => f.site === 101)?.name).toBe("Heron Bank");
    expect(named.find((f) => f.site === 105)?.name).toBe("Site 2");
  });

  test("its land in tiles, as land to buy plot by plot, beside what the yard owns now", () => {
    expect(landWords(22_322, 192)).toBe("22,322 tiles to buy, plot by plot. Your yard owns 192 tiles now.");
    expect(landWords(22_322, 0)).toBe("22,322 tiles to buy, plot by plot.");
  });
});

describe("suggestions", () => {
  test("the free sites nearest the square, then one by water, one wooded and the one with most room, none twice", () => {
    const marks = marksOf(FACTS, null, [], reachBox([]));
    for (const f of FACTS) marks.set(f.site, { is: "free" });
    marks.set(105, { is: "taken", name: "Birchwood" });
    expect(suggest(FACTS, marks).map((s) => [s.why, s.site.site])).toEqual([
      ["Nearest the square", 101],
      ["Nearest the square", 102],
      ["Nearest the square", 106],
      ["By the water", 108],
      ["Wooded", 103],
      ["Most room", 104],
    ]);
  });

  test('each heading true of every site it stands over: no "Most room" over a site when a larger free one is suggested already', () => {
    // Site 101, the nearest, made the largest: 107, left after the nearest three, has less room than it.
    const facts = FACTS.map((f) => (f.site === 101 ? { ...f, area: 20_000 } : f));
    const marks = marksOf(facts, null, [], reachBox([]));
    for (const f of facts)
      marks.set(f.site, [101, 102, 106, 107].includes(f.site) ? { is: "free" } : { is: "taken", name: null });
    expect(suggest(facts, marks).map((s) => [s.why, s.site.site])).toEqual([
      ["Nearest the square", 101],
      ["Nearest the square", 102],
      ["Nearest the square", 106],
    ]);
  });

  test("none of a kind where no free site has it", () => {
    const marks = marksOf(FACTS, null, [], reachBox([]));
    for (const f of FACTS) marks.set(f.site, f.site === 101 ? { is: "free" } : { is: "taken", name: null });
    expect(suggest(FACTS, marks).map((s) => s.why)).toEqual(["Nearest the square"]);
  });

  test("near a friend: the free sites next door to theirs, by a name typed in any case or begun", () => {
    const marks = marksOf(FACTS, null, [], reachBox([]));
    for (const f of FACTS) marks.set(f.site, { is: "free" });
    marks.set(106, { is: "taken", name: "Quillon" });
    marks.set(102, { is: "taken", name: "Birchwood" });
    const found = nearFriend(FACTS, marks, "quil");
    expect(found?.friend).toBe("Quillon");
    expect(found?.theirs.number).toBe(byNumber(4).number);
    expect(found?.free.map((f) => f.site)).toEqual([101, 105, 103, 107]);
    expect(nearFriend(FACTS, marks, "QUILLON ")?.friend).toBe("Quillon");
    expect(nearFriend(FACTS, marks, "Nobody")).toBeNull();
    expect(nearFriend(FACTS, marks, "")).toBeNull();
  });
});

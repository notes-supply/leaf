/**
 * Which yards are yours and where (`places.ts`): the home first and then each outpost in the order
 * taken, each where Leaf says its site stands, Leaf asked once a land; a yard Leaf does not place left
 * out; and which of them a tile of the country is on; what each is called in the list, where it is
 * gone to, and how far it is by road.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { along, roadsWay } from "@sequoia-leaf/country";
import { addOutpost, create, type Land, NONE, type Yard } from "@sequoia-leaf/factory";

import { routeCountry } from "../test/route-country.ts";
import { outsideGate } from "./figure/gate.ts";
import {
  drivingOn,
  forgetPlaces,
  fromHomeWords,
  leftWords,
  outpostName,
  placeDoor,
  placeDrive,
  placeName,
  readPlaceDrives,
  roadTiles,
  roadWay,
  wayFrom,
  wayWords,
  type YourPlace,
  yourPlaceAt,
  yourPlaces,
} from "./places.ts";
import type { Site } from "./site.ts";

afterEach(forgetPlaces);

/** A land of a fresh yard, named as a land record is. */
const landNamed = (id: string, seed: number): Land => ({ ...create({ seed }).land, id });

/** Leaf's word on each land by its id, and how often each was asked. */
function leafOf(sites: Readonly<Record<string, Site>>) {
  const asked: string[] = [];
  return {
    asked,
    ask: async (land: Land): Promise<Site | null> => {
      asked.push(land.id ?? "");
      return sites[land.id ?? ""] ?? null;
    },
  };
}

const site = (town: number, x: number, y: number, kind: Site["kind"]): Site => ({
  kind,
  town,
  box: { x, y, w: 200, h: 200 },
  gate: { x: x + 100, y },
  owner: "Tester",
});

/** A home on its land and two outposts, taken in turn. */
function player(): Yard {
  const home = create({ seed: 3 });
  Object.assign(home, { land: landNamed("home-land", 3) });
  addOutpost(home, landNamed("first-land", 4), 701);
  addOutpost(home, landNamed("second-land", 5), 702);
  return home;
}

const SITES = {
  "home-land": site(0, 32_000, 32_000, "home"),
  "first-land": site(3, 35_000, 30_000, "outpost"),
  "second-land": site(7, 28_000, 36_000, "outpost"),
};

describe("your places", () => {
  test("the home first, then each outpost in the order taken, each where Leaf says it stands", async () => {
    const leaf = leafOf(SITES);
    const places = await yourPlaces(player(), leaf.ask);
    expect(places.map((p) => [p.kind, p.site, p.where.town])).toEqual([
      ["home", null, 0],
      ["outpost", 701, 3],
      ["outpost", 702, 7],
    ]);
  });

  test("Leaf is asked once a land; a yard whose land it does not place is left out, and asked again next time", async () => {
    const leaf = leafOf({ "home-land": SITES["home-land"], "first-land": SITES["first-land"] });
    const me = player();
    await yourPlaces(me, leaf.ask);
    const again = await yourPlaces(me, leaf.ask);
    expect(again.map((p) => p.site)).toEqual([null, 701]);
    expect(leaf.asked.filter((id) => id === "home-land")).toHaveLength(1);
    expect(leaf.asked.filter((id) => id === "second-land")).toHaveLength(2);
  });

  test("which of them a tile of the country is on: one of its yard's plots, where its site stands", async () => {
    const places = await yourPlaces(player(), leafOf(SITES).ask);
    const first = places[1];
    if (first === undefined) throw new Error("no first outpost");
    const { land } = first.yard;
    const i = land.plot.findIndex((p) => p !== NONE);
    const [x, y] = [i % land.w, Math.floor(i / land.w)];
    const { box } = first.where;
    expect(yourPlaceAt(places, box.x + x, box.y + y)?.site).toBe(701);
    expect(yourPlaceAt(places, box.x - 1, box.y - 1)).toBeNull();
    expect(yourPlaceAt(places, 0, 0)).toBeNull();
  });

  test("called Home, then each outpost by its town, a town's second as its second", async () => {
    const me = player();
    addOutpost(me, landNamed("third-land", 6), 703);
    const leaf = leafOf({ ...SITES, "third-land": site(3, 36_000, 30_000, "outpost") });
    const places = await yourPlaces(me, leaf.ask);
    const towns = new Map([
      [0, "Guild Town"],
      [3, "Stonehill"],
      [7, "Fernby"],
    ]);
    expect(places.map((p) => placeName(p, places, towns))).toEqual([
      "Home",
      "Outpost in Stonehill",
      "Outpost in Fernby",
      "Second outpost in Stonehill",
    ]);
  });

  test("gone to just outside its gate, and how far by road: straight in one town, else by the roads between the towns", async () => {
    const rc = routeCountry();
    const [capital, other] = [rc.region.layout.towns[0], rc.region.layout.roads[0]?.to];
    const there = other === undefined ? undefined : rc.region.layout.towns[other];
    if (capital === undefined || there === undefined) throw new Error("no towns");
    const places = await yourPlaces(
      player(),
      leafOf({ ...SITES, "first-land": site(there.id, there.x + 30, there.y + 30, "outpost") }).ask,
    );
    const away = places[1];
    if (away === undefined) throw new Error("no outpost");
    const o = outsideGate(away.yard);
    expect(placeDoor(away)).toEqual({ x: away.where.box.x * 16 + o.x, y: away.where.box.y * 16 + o.y });
    const door = placeDoor(away);
    const near = { x: door.x + 160, y: door.y };
    expect(roadTiles(rc.region, near, away)).toBeCloseTo(10, 6);
    const square = { x: capital.x * 16, y: capital.y * 16 };
    const roads = along(roadsWay(rc.region.layout, capital.id, there.id) ?? []);
    const end = Math.hypot(door.x / 16 - there.x, door.y / 16 - there.y);
    expect(roadTiles(rc.region, square, away)).toBeCloseTo(roads + end, 6);
    // As a drive's two parts: the roads between the squares, and the ends (here, from its town's square to its gate) as lanes.
    const parts = roadWay(rc.region, square, away);
    expect([parts.roads, parts.lanes]).toEqual([roads, expect.closeTo(end, 6)]);
  });
});

/** The page's own way, all of it lanes (within one town) or with roads between. */
const own = (lanes: number, roads = 0) => ({ lanes, roads });

describe("how far a way is, in words", () => {
  test("on foot, tiles by the page's own way: under a tile, here; a tile; tiles, whole, with their thousands", () => {
    expect([0.4, 1.2, 2, 40].map((tiles) => wayWords({ parts: own(tiles), walk: true }))).toEqual([
      "Here",
      "1 tile",
      "2 tiles",
      "40 tiles",
    ]);
  });

  test("a drive under a minute, its tiles; a minute or more, about its time, never a bare count of tiles", () => {
    // 300 tiles of road, 4.2 s; 1,490 of lanes and 6,171 of roads (Broadfield from home), 139 s.
    expect([wayWords({ parts: own(0, 300) }), wayWords({ parts: own(1_490, 6_171) })]).toEqual([
      "300 tiles",
      "about 2 minutes",
    ]);
    // The page's ends go at the lane pace (28), its roads at the road pace: 3,000 tiles of lanes are 107 s, not the 42 s of road.
    expect([wayWords({ parts: own(3_000) }), wayWords({ parts: own(0, 3_000) })]).toEqual([
      "about 2 minutes",
      "3,000 tiles",
    ]);
    // Leaf's drive where it has measured one: 1,204 tiles of lanes at 28 a second and 35,802 of roads at 72, 540 s.
    expect(wayWords({ parts: own(500, 33_500), drive: { lanes: 1_204, roads: 35_802 } })).toBe("about 9 minutes");
    // Leaf's drive under a minute: the page's own short way, in tiles.
    expect(wayWords({ parts: own(900), drive: { lanes: 96, roads: 2 } })).toBe("900 tiles");
    // A minute, and an hour.
    expect([wayWords({ parts: own(28 * 60) }), wayWords({ parts: own(0, 72 * 3_600) })]).toEqual([
      "about 1 minute",
      "about 60 minutes",
    ]);
  });

  test("how much is left of a drive, in the words it set off with: about how long, and under a minute its tiles", () => {
    // Leaf's drive of 1,204 tiles of lanes and 35,802 of roads: 43 s and 497 s at 28 and 72 a second, 540 s.
    const drive = { lanes: 1_204, roads: 35_802 };
    const trip = { leg: 3 };
    drivingOn(trip, { parts: own(1_000, 35_000), drive, walk: true });
    expect([leftWords(trip, 36_000), leftWords(trip, 18_000), leftWords(trip, 2_000)]).toEqual([
      "about 9 minutes",
      "about 5 minutes",
      "2,000 tiles",
    ]);
    // The trip's next drive, the page noted nothing of: all of it road (72 a second).
    trip.leg = 4;
    expect([leftWords(trip, 2_000), leftWords(trip, 10_000)]).toEqual(["2,000 tiles", "about 2 minutes"]);
  });

  test("an outpost of yours, by its town and the order taken, as Your places names it", () => {
    expect([outpostName(0, "Broadfield"), outpostName(1, "Broadfield"), outpostName(4, "Broadfield")]).toEqual([
      "Outpost in Broadfield",
      "Second outpost in Broadfield",
      "Outpost 5 in Broadfield",
    ]);
  });

  test("from your home, as an outpost's offer says it", () => {
    // 1,204 tiles of lanes at 28 a second and 35,802 of roads at 72: 540 s.
    expect(fromHomeWords({ lanes: 1_204, roads: 35_802 })).toBe("About 9 minutes' drive from your home.");
    expect(fromHomeWords({ lanes: 28 * 60, roads: 0 })).toBe("About 1 minute's drive from your home.");
    expect(fromHomeWords({ lanes: 96, roads: 2 })).toBe("Under a minute's drive from your home.");
  });

  test("said from where you stand: at home, with Leaf's drive where it gave one; away, the page's own way alone", () => {
    const [drive, parts] = [
      { lanes: 1_204, roads: 35_802 },
      { lanes: 500, roads: 35_500 },
    ];
    expect([wayFrom(true, drive, parts), wayFrom(false, drive, parts), wayFrom(true, null, parts, true)]).toEqual([
      { parts, walk: false, drive },
      { parts, walk: false, drive: null },
      { parts, walk: true, drive: null },
    ]);
  });
});

/** One of your places, by its site (none: the home). */
const yard = (n: number | null): YourPlace => ({
  yard: create({ seed: 1 }),
  site: n,
  kind: n === null ? "home" : "outpost",
  where: site(0, 0, 0, n === null ? "home" : "outpost"),
});

describe("Leaf's drives to your places", () => {
  test("read: the home's and each outpost's by its site; a drive of none where no way joins them", () => {
    const d = readPlaceDrives({
      status: 200,
      body: {
        places: [
          { site: 7, kind: "home", town: 0, drive: { lanes: 0, roads: 0 } },
          { site: 91, kind: "outpost", town: 2, drive: { lanes: 1_204, roads: 35_802 } },
          { site: 92, kind: "outpost", town: 3, drive: null },
        ],
      },
    });
    expect([placeDrive(d, yard(null)), placeDrive(d, yard(91)), placeDrive(d, yard(92))]).toEqual([
      { lanes: 0, roads: 0 },
      { lanes: 1_204, roads: 35_802 },
      null,
    ]);
  });

  test("coming, shut, no home, and anything else", () => {
    expect(readPlaceDrives({ status: 202, body: { code: "coming", seconds: 3 } })).toEqual({
      is: "coming",
      seconds: 3,
    });
    expect(readPlaceDrives({ status: 404, body: { code: "country_shut" } })).toEqual({ is: "shut" });
    expect(readPlaceDrives({ status: 200, body: { places: [] } })).toEqual({
      is: "drives",
      home: null,
      outposts: new Map(),
    });
    for (const places of [
      [{ site: 7, kind: "home", drive: { lanes: 0.5, roads: 0 } }],
      [{ site: 7, kind: "shed", drive: null }],
      [{ site: "7", kind: "home", drive: null }],
      [{ site: 7, kind: "home" }],
    ])
      expect(readPlaceDrives({ status: 200, body: { places } })).toEqual({ is: "failed" });
  });
});

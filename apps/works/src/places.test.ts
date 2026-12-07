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
import { forgetPlaces, placeDoor, placeName, roadTiles, wayWords, yourPlaceAt, yourPlaces } from "./places.ts";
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
  });
});

describe("how far a way is, in words", () => {
  test("one function says it everywhere: under a tile, here; a tile; tiles, whole, with their thousands", () => {
    expect([wayWords(0.4), wayWords(1.2), wayWords(2), wayWords(34_330.6)]).toEqual([
      "Here",
      "1 tile",
      "2 tiles",
      "34,331 tiles",
    ]);
  });
});

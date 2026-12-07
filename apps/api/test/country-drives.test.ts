/**
 * The drive to a place from a member's home, one length for each journey (`docs/COUNTRY.md` 10): the
 * lanes-and-roads length the plan measures between the two sites' gates, as a cart route between them
 * goes, said as its lanes' tiles and its roads' (`legsOf`), which add up to the route's length
 * (`routeLength`); worked out on the sites' thread and kept for the town and the home (`Sites.drives`).
 * A town's sites as outposts each say it (`drive`), and so do the member's places
 * (`GET /v1/game/country/places`); none for a member with no home.
 */
import { describe, expect, it } from "bun:test";

import type { PlayerId } from "@sequoia-leaf/core";
import { legsOf, routeLength } from "@sequoia-leaf/country";
import * as F from "@sequoia-leaf/factory";
import { Effect } from "effect";

import { CountrySites, type Sites } from "../src/country/sites.ts";
import { alice, bob, countryLeaves, jsonOf, keep } from "./country-leaf.ts";
import { A, B, OUTPOST, OUTPOST2, testRegion } from "./country-sites.ts";
import { until } from "./waits.ts";

const { leafWith } = countryLeaves();
type Leaf = ReturnType<typeof leafWith>;

/** The drive from a home's site to a site as the plan's legs give it, its lanes and its roads: what Leaf must say. */
const driveTo = (from: number, site: number): { lanes: number; roads: number } | null => {
  const legs = legsOf(testRegion().layout, from, site)?.legs;
  return legs === undefined ? null : { lanes: legs[0] + legs[2], roads: legs[1] };
};
const TOWN = () => OUTPOST().town;
const outposts = (l: Leaf, who: string) => l.settled(who, "GET", `/v1/game/country/towns/${TOWN()}/outposts`);
/** Each site of an answer's list with its drive, by site. */
const drives = async (r: Response): Promise<[unknown, unknown][]> => {
  const body = await jsonOf(r);
  return (Array.isArray(body["sites"]) ? body["sites"] : [])
    .map((s: unknown): [unknown, unknown] => [Reflect.get(Object(s), "site"), Reflect.get(Object(s), "drive")])
    .toSorted((a, b) => Number(a[0]) - Number(b[0]));
};
const bySite = (from: number): [number, { lanes: number; roads: number } | null][] =>
  [OUTPOST().n, OUTPOST2().n].toSorted((a, b) => a - b).map((n) => [n, driveTo(from, n)]);

/** A member with a tier 7 yard, Coins for an outpost, and a home on `site`. */
async function homed(l: Leaf, who: "alice" | "bob", player: PlayerId, site: number) {
  const y = F.create({ seed: 7, tier: 7 });
  y.till = 60_000 * F.MILLI;
  await keep(l.leaf, player, y);
  expect((await l.settled(who, "POST", "/v1/game/country/homes", { site })).status).toBe(200);
}

describe("the drive from a member's home", () => {
  it("is said for each of a town's sites as outposts: its lanes and its roads from the home's gate, as a cart route goes, adding up to the route's length", async () => {
    const l = leafWith();
    await homed(l, "alice", alice, A.n);
    const said = await drives(await outposts(l, "alice"));
    expect(said).toEqual(bySite(A.n));
    // Lanes and roads both, adding up to the route's length, which a route card says.
    for (const [site, drive] of said) {
      const { lanes, roads } = Object(drive);
      expect([lanes > 0, roads > 0, lanes + roads]).toEqual([
        true,
        true,
        routeLength(testRegion().layout, A.n, Number(site)),
      ]);
    }
  });

  it("is each member's own, from their own home, worked out off the request: the first ask is coming, then every drive's ends answer another at once", async () => {
    const l = leafWith();
    await homed(l, "alice", alice, A.n);
    // Nothing worked out yet: the first ask is coming, and every drive's ends are set going meanwhile.
    const first = await l.call("alice", "GET", `/v1/game/country/towns/${TOWN()}/outposts`);
    expect([first.status, (await jsonOf(first))["code"]]).toEqual([202, "coming"]);
    expect(await drives(await outposts(l, "alice"))).toEqual(bySite(A.n));
    const kept = () =>
      l.leaf.run(
        CountrySites.use((s) => (s === null ? Effect.succeed(false) : Effect.map(s.ends, (a) => a.is === "kept"))),
      );
    await until(kept, "every drive's ends");
    // Bob's home is another: his drives, said at once from the ends, his own.
    await homed(l, "bob", bob, B.n);
    const his = await l.call("bob", "GET", `/v1/game/country/towns/${TOWN()}/outposts`);
    expect(his.status).toBe(200);
    expect(await drives(his)).toEqual(bySite(B.n));
    expect(bySite(B.n)).not.toEqual(bySite(A.n));
  });

  it("made ahead (every drive's ends, `warm.ts`), is said at the first ask, as the plan says it", async () => {
    const l = leafWith(true, ":memory:", undefined, { warm: true });
    expect((await l.call("alice", "GET", "/v1/game/hello")).status).toBe(200);
    const kept = (ask: (s: Sites) => Effect.Effect<{ readonly is: string }>) =>
      l.leaf.run(
        CountrySites.use((s) => (s === null ? Effect.succeed(false) : Effect.map(ask(s), (a) => a.is === "kept"))),
      );
    await until(() => kept((s) => s.ends), "every drive's ends");
    await until(() => kept((s) => s.outposts(TOWN())), "the town's sites as outposts");
    await homed(l, "alice", alice, A.n);
    const first = await l.call("alice", "GET", `/v1/game/country/towns/${TOWN()}/outposts`);
    expect(first.status).toBe(200);
    expect(await drives(first)).toEqual(bySite(A.n));
  });

  it("is none for a member with no home", async () => {
    const l = leafWith();
    await keep(l.leaf, alice, F.create({ seed: 7, tier: 7 }));
    expect(await drives(await outposts(l, "alice"))).toEqual(bySite(A.n).map(([n]) => [n, null]));
  });

  it("is said of each of the member's places: the home's none, and each outpost's lanes and roads from the home's gate", async () => {
    const l = leafWith();
    await homed(l, "alice", alice, A.n);
    const took = await l.settled("alice", "POST", "/v1/game/country/outposts", {
      site: OUTPOST().n,
      price: F.OUTPOST_FIRST,
    });
    expect(took.status).toBe(200);
    const places = await l.settled("alice", "GET", "/v1/game/country/places");
    expect([places.status, await jsonOf(places)]).toEqual([
      200,
      {
        places: [
          { site: A.n, kind: "home", town: 0, drive: { lanes: 0, roads: 0 } },
          { site: OUTPOST().n, kind: "outpost", town: TOWN(), drive: driveTo(A.n, OUTPOST().n) },
        ],
      },
    ]);
  });

  it("gives a member with no home no places", async () => {
    const l = leafWith();
    await keep(l.leaf, alice, F.create({ seed: 7 }));
    expect(await jsonOf(await l.settled("alice", "GET", "/v1/game/country/places"))).toEqual({ places: [] });
  });
});

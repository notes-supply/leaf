/**
 * A site whose land Leaf cannot make (`src/country/sites.ts`): the take is refused in words, never a
 * fault; Leaf says so in its log; and the site is offered no more, as a home or as an outpost, while
 * every other site takes as before.
 */
import { describe, expect, it } from "bun:test";

import * as F from "@sequoia-leaf/factory";
import { Effect } from "effect";

import { LAND_NOT_MADE } from "../src/country/sites.ts";
import { alice, bob, countryLeaves, jsonOf, keep } from "./country-leaf.ts";
import { A, B, OUTPOST, OUTPOST2, testSites } from "./country-sites.ts";
import type { Fakes, LogLine } from "./support.ts";

const { leafWith } = countryLeaves();

/** Making a land that throws, as one too large to hold its plots did. */
const throwing = () =>
  Effect.sync((): never => {
    throw new Error("A land of 270 plots.");
  });

/** The test country's sites, but that the land of `site` throws as it is made. */
const throwingAt =
  (site: number): NonNullable<Fakes["sites"]> =>
  () =>
    Effect.map(testSites(), (w) => ({
      ...w,
      land: (n: number, reached: readonly string[]) => (n === site ? throwing() : w.land(n, reached)),
      outpostLand: (n: number) => (n === site ? throwing() : w.outpostLand(n)),
    }));

/** The sites of an answer's list, as [site, holds or free]. */
const listed = (body: Record<string, unknown>, key: "holds" | "free"): [unknown, unknown][] =>
  (Array.isArray(body["sites"]) ? body["sites"] : []).map((c: unknown) => [
    Reflect.get(Object(c), "site"),
    Reflect.get(Object(c), key),
  ]);

describe("a site whose land cannot be made", () => {
  it("as a home: the take is refused in words, Leaf logs it, the site is offered no more, and another takes as before", async () => {
    const logged: LogLine[] = [];
    const l = leafWith(true, ":memory:", undefined, { sites: throwingAt(A.n), logged, logLevel: "Info" });
    await keep(l.leaf, alice, F.create({ seed: 7 }));
    const res = await l.settled("alice", "POST", "/v1/game/country/homes", { site: A.n });
    expect([res.status, await jsonOf(res)]).toEqual([409, { code: "land_not_made", message: LAND_NOT_MADE }]);
    expect(logged.filter((line) => line.message === "country_land_not_made").map((line) => line.annotations)).toEqual([
      expect.objectContaining({ site: A.n }),
    ]);
    const choices = await jsonOf(await l.settled("alice", "GET", "/v1/game/country/towns/0/homes"));
    const holds = new Map(listed(choices, "holds"));
    expect([holds.get(A.n), holds.get(B.n)]).toEqual([false, true]);
    expect((await l.settled("alice", "POST", "/v1/game/country/homes", { site: B.n })).status).toBe(200);
  });

  it("as an outpost: the take is refused in words, and the town's list offers it no more", async () => {
    const l = leafWith(true, ":memory:", undefined, { sites: throwingAt(OUTPOST().n) });
    const y = F.create({ seed: 7, tier: 7 });
    y.till = 60_000 * F.MILLI;
    await keep(l.leaf, bob, y);
    expect((await l.settled("bob", "POST", "/v1/game/country/homes", { site: A.n })).status).toBe(200);
    const res = await l.settled("bob", "POST", "/v1/game/country/outposts", {
      site: OUTPOST().n,
      price: F.OUTPOST_FIRST,
    });
    expect([res.status, await jsonOf(res)]).toEqual([409, { code: "land_not_made", message: LAND_NOT_MADE }]);
    const list = await jsonOf(await l.settled("bob", "GET", `/v1/game/country/towns/${OUTPOST().town}/outposts`));
    expect(listed(list, "free").map(([site]) => site)).toEqual([OUTPOST2().n]);
  });
});

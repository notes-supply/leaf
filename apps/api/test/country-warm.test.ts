/**
 * The country made ahead (`src/country/warm.ts`), and what it saves a member: with Leaf making it from
 * its start, a town's natural lands are made with nobody asking, and its map far out is there at the
 * first ask. And a take on a site whose natural land is made is given that land, read not made
 * (`naturalTaking`): a home for a yard within the first ring, and every outpost; the same record its
 * making gives, and nothing asked of the sites' thread.
 */
import { describe, expect, it } from "bun:test";

import * as F from "@sequoia-leaf/factory";
import { Effect, Option } from "effect";

import { Claims } from "../src/country/claims.ts";
import { NaturalLands } from "../src/country/natural.ts";
import { alice, countryLeaves, keep } from "./country-leaf.ts";
import { A, B, OUTPOST, SITES, testSites } from "./country-sites.ts";
import type { LogLine } from "./support.ts";
import { until } from "./waits.ts";

const { leafWith } = countryLeaves();
type Leaf = ReturnType<typeof leafWith>;

const naturalOf = (l: Leaf, site: number) => l.leaf.run(NaturalLands.use((n) => Effect.succeed(n.site(site))));
const claimOf = (l: Leaf, site: number) =>
  l.leaf.run(Claims.use((c) => c.ofSite(site))).then((c) => (Option.isSome(c) ? c.value.landId : null));

/** The test country's sites, counting the lands the sites' thread is asked to make for one site (`site`). */
function counting(site: number) {
  const made = { lands: 0 };
  const count = (n: number): void => void (n === site && (made.lands += 1));
  const sites = () =>
    Effect.map(testSites(), (w) => ({
      ...w,
      land: (n: number, reached: readonly string[]) => Effect.suspend(() => (count(n), w.land(n, reached))),
      outpostLand: (n: number) => Effect.suspend(() => (count(n), w.outpostLand(n))),
    }));
  return { made, sites };
}

/** The test country's sites, but that the land of site B cannot be made. */
const unmadeAtB = () =>
  Effect.map(testSites(), (w) => ({
    ...w,
    land: (n: number, reached: readonly string[]) =>
      n === B.n ? Effect.die(new Error("A land of 270 plots.")) : w.land(n, reached),
  }));

describe("the country made ahead", () => {
  it("makes the capital's natural lands and map with nobody asking: once it says so, the first ask of the map is answered", async () => {
    const logged: LogLine[] = [];
    const l = leafWith(true, ":memory:", undefined, { warm: true, logged, logLevel: "Info" });
    // The routes, and with them the making ahead, begin with the first call; nobody asks of the country.
    expect((await l.call("alice", "GET", "/v1/game/hello")).status).toBe(200);
    const said = () =>
      logged.some((line) => line.message === "country_warm" && Reflect.get(Object(line.annotations), "town") === 0);
    await until(said, "the making ahead says the capital is made");
    expect((await Promise.all(SITES.map((s) => naturalOf(l, s.n)))).every((n) => n !== undefined)).toBe(true);
    expect((await l.call("bob", "GET", "/v1/game/country/towns/0/sitemap")).status).toBe(200);
  });

  it("passes over a town whose lands cannot all be made, saying which, and goes on to what comes after", async () => {
    const logged: LogLine[] = [];
    const l = leafWith(true, ":memory:", undefined, { sites: unmadeAtB, warm: true, logged, logLevel: "Info" });
    expect((await l.call("alice", "GET", "/v1/game/hello")).status).toBe(200);
    const line = (message: string) => logged.find((l2) => l2.message === message);
    await until(() => line("country_warm_drives") !== undefined, "the making ahead goes on to every drive's ends");
    expect(Object(line("country_warm_unmade")?.annotations)).toMatchObject({ town: 0, missing: [B.n] });
    // The making ahead looks again each second, and every drive's ends are a "coming" first: some seconds.
  }, 30_000);

  it("is never begun in a test that does not ask for it", async () => {
    const l = leafWith(true);
    expect((await l.call("alice", "GET", "/v1/game/hello")).status).toBe(200);
    await Bun.sleep(50);
    expect(await naturalOf(l, A.n)).toBeUndefined();
  });
});

describe("a take on a site whose natural land is made", () => {
  it("as a home, for a yard within the first ring: the natural land's own record, and no land made", async () => {
    const { made, sites } = counting(A.n);
    const l = leafWith(true, ":memory:", undefined, { sites, warm: true });
    expect((await l.call("alice", "GET", "/v1/game/hello")).status).toBe(200);
    await until(async () => (await naturalOf(l, A.n)) !== undefined, "A's natural land");
    const natural = await naturalOf(l, A.n);
    await keep(l.leaf, alice, F.create({ seed: 7 }));
    const before = made.lands;
    expect((await l.settled("alice", "POST", "/v1/game/country/homes", { site: A.n })).status).toBe(200);
    expect(await claimOf(l, A.n)).toBe(natural?.id ?? "none");
    expect(made.lands - before).toBe(0);
  });

  it("as an outpost: the natural land's own record, and no land made", async () => {
    const { made, sites } = counting(OUTPOST().n);
    const l = leafWith(true, ":memory:", undefined, { sites });
    // The town's lands asked for, as its map far out asks: its natural lands are made.
    expect((await l.settled("alice", "GET", `/v1/game/country/towns/${OUTPOST().town}/lands`)).status).toBe(200);
    await until(async () => (await naturalOf(l, OUTPOST().n)) !== undefined, "the outpost site's natural land");
    const natural = await naturalOf(l, OUTPOST().n);
    const y = F.create({ seed: 7, tier: 7 });
    y.till = 60_000 * F.MILLI;
    await keep(l.leaf, alice, y);
    expect((await l.settled("alice", "POST", "/v1/game/country/homes", { site: A.n })).status).toBe(200);
    const before = made.lands;
    const took = await l.settled("alice", "POST", "/v1/game/country/outposts", {
      site: OUTPOST().n,
      price: F.OUTPOST_FIRST,
    });
    expect(took.status).toBe(200);
    expect(await claimOf(l, OUTPOST().n)).toBe(natural?.id ?? "none");
    expect(made.lands - before).toBe(0);
  });
});

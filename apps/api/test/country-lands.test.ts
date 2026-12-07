/**
 * Every home site's land, taken or free (`country/natural.ts`, `GET /v1/game/country/towns/:town/lands`):
 * a free site's natural land made in the background from the first asking and kept, each read at
 * `GET /land/<id>` as the land its rule makes with no yard; a taken site's, its claim's; nothing while
 * the country is shut; and a Leaf started again on the same database makes nothing again.
 */
import { describe, expect, it } from "bun:test";
import { join } from "node:path";

import { homeRule, outpostRule, siteLand } from "@sequoia-leaf/country";
import { landText } from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { Effect } from "effect";

import { landId } from "../src/play/lands.ts";
import { alice, countryLeaves, jsonOf, keep } from "./country-leaf.ts";
import { A, OUTPOST, OUTPOST2, SITES, testRegion, testSites } from "./country-sites.ts";
import type { LogLine } from "./support.ts";

const { leafWith, folder } = countryLeaves();

/** A town's lands, as anybody reads them. */
interface Lands {
  readonly town: number;
  readonly sites: readonly { readonly site: number; readonly land: string | null; readonly taken: boolean }[];
}
const isLands = (v: unknown): v is Lands =>
  typeof v === "object" && v !== null && "sites" in v && Array.isArray(v.sites);
/** A town's lands as answered now: none while its sites are being worked out. */
async function landsOf(app: { request: (path: string) => Promise<Response> }, town = 0): Promise<Lands | null> {
  const res = await app.request(`/v1/game/country/towns/${town}/lands`);
  const v: unknown = await res.json();
  if (res.status === 202) return null;
  if (!isLands(v)) throw new Error("Not a town's lands");
  return v;
}

/** A town's lands once every one is named, asked again every 20 ms for up to a minute. */
async function allNamed(app: { request: (path: string) => Promise<Response> }, town = 0, tries = 3000): Promise<Lands> {
  const lands = await landsOf(app, town);
  if (lands === null && tries > 0) {
    await Bun.sleep(20);
    return allNamed(app, town, tries - 1);
  }
  if (lands === null) throw new Error("The town's sites were never worked out");
  if (lands.sites.every((s) => s.land !== null) || tries === 0) return lands;
  await Bun.sleep(20);
  return allNamed(app, town, tries - 1);
}

describe("a town's lands", () => {
  it("says in the log when a town's natural lands are all made: how many made, how many kept already, and how long", async () => {
    const db = join(folder(), "leaf.db");
    const logged: LogLine[] = [];
    const { app } = leafWith(true, db, undefined, { logged, logLevel: "Info" });
    await allNamed(app);
    const said = async (lines: LogLine[], tries = 500): Promise<LogLine | undefined> => {
      const line = lines.find((l) => l.message === "country_natural_lands");
      if (line !== undefined || tries === 0) return line;
      await Bun.sleep(10);
      return said(lines, tries - 1);
    };
    const first = await said(logged);
    expect(first?.annotations).toMatchObject({ town: 0, made: SITES.length, kept: 0 });
    expect(typeof first?.annotations["ms"]).toBe("number");
    // Started again on the same database: nothing to make, and the log says so.
    const again: LogLine[] = [];
    await allNamed(leafWith(true, db, undefined, { logged: again, logLevel: "Info" }).app);
    expect((await said(again))?.annotations).toMatchObject({ town: 0, made: 0, kept: SITES.length });
  }, 120_000);

  it("names each home site's land: a free one's natural land, made from the first asking, and a taken one's, its claim's", async () => {
    const db = join(folder(), "leaf.db");
    const { leaf, app, call, settled } = leafWith(true, db);
    // At first the town's sites are being worked out: ask again in so many seconds.
    const first = await app.request("/v1/game/country/towns/0/lands");
    expect([first.status, first.headers.get("retry-after")]).toEqual([202, "2"]);
    const named = await allNamed(app);
    const answered = await app.request("/v1/game/country/towns/0/lands");
    expect([answered.status, answered.headers.get("cache-control")]).toEqual([200, "public, max-age=60"]);
    expect(named.sites.map((s) => s.site).toSorted((a, b) => a - b)).toEqual(
      SITES.map((p) => p.n).toSorted((a, b) => a - b),
    );
    const region = testRegion();
    for (const s of named.sites) {
      const site = SITES.find((p) => p.n === s.site);
      if (site === undefined) throw new Error(`No site ${s.site}`);
      const text = landText(siteLand(region, site, homeRule()));
      expect([s.taken, s.land]).toEqual([false, landId(text)]);
      // oxlint-disable-next-line no-await-in-loop -- one record at a time is plenty for four
      const record = await app.request(`/land/${s.land ?? ""}`);
      // oxlint-disable-next-line no-await-in-loop -- as above
      expect([record.status, await record.text()]).toEqual([200, text]);
    }
    // Alice takes a home: its land is now her claim's.
    await keep(leaf, alice, staged("gate"));
    expect((await call("alice", "GET", "/v1/game/me")).status).toBe(200);
    const taken = await settled("alice", "POST", "/v1/game/country/homes", { site: A.n });
    const claimed = String((await jsonOf(taken))["land"]);
    expect((await landsOf(app))?.sites.find((s) => s.site === A.n)).toEqual({ site: A.n, land: claimed, taken: true });
    // Started again on the same database, Leaf names every free site's land as it did, and makes none again.
    const made = { lands: 0 };
    const counted = () =>
      Effect.map(testSites(), (w) => ({
        ...w,
        land: (site: number, reached: readonly string[]) => {
          made.lands++;
          return w.land(site, reached);
        },
      }));
    const again = leafWith(true, db, undefined, { sites: counted });
    const asked = await allNamed(again.app);
    expect(asked.sites.filter((s) => !s.taken).map((s) => s.land)).toEqual(
      named.sites.filter((s) => s.site !== A.n).map((s) => s.land),
    );
    await Bun.sleep(200);
    expect(made.lands).toBe(0);
  }, 120_000);

  it("names a town open for outposts its sites' lands too: a free one's under its town's outpost rule", async () => {
    const { app } = leafWith(true);
    const region = testRegion();
    const [one, two] = [OUTPOST(), OUTPOST2()];
    const town = region.layout.towns.find((t) => t.id === one.town);
    const rule = town === undefined ? null : outpostRule(town.kind);
    if (rule === null) throw new Error("The test country's outpost town takes no outposts");
    const named = await allNamed(app, one.town);
    expect(named.sites.map((s) => s.site).toSorted((a, b) => a - b)).toEqual([one.n, two.n].toSorted((a, b) => a - b));
    for (const p of [one, two])
      expect(named.sites.find((s) => s.site === p.n)?.land).toBe(landId(landText(siteLand(region, p, rule))));
  }, 120_000);

  it("is nothing while the country is shut", async () => {
    const { app } = leafWith(false);
    const shut = await app.request("/v1/game/country/towns/0/lands");
    expect([shut.status, await shut.json()]).toEqual([
      404,
      { code: "country_shut", message: "The country is not open yet" },
    ]);
  });
});

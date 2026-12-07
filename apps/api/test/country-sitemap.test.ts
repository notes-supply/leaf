/**
 * A town's sites far out, each from its own land (`country/sitemap-route.ts`,
 * `GET /v1/game/country/towns/:town/sitemap`): every site its lands list names with its box, each
 * tile as a far rung draws it from the site's land's record (its plots, redwoods, stream);
 * a taken site's from its claim's land; gzipped for a browser that takes it; coming while the town's
 * sites are worked out; nothing while the country is shut.
 */
import { describe, expect, it } from "bun:test";
import { gunzipSync } from "node:zlib";

import { homeRule, readTownSiteMap, type SiteCodes, siteCodes, siteLand, TOWNS } from "@sequoia-leaf/country";
import { landFromRecord, landOf } from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";
import { Effect } from "effect";

import { landId } from "../src/play/lands.ts";
import { alice, countryLeaves, jsonOf, keep } from "./country-leaf.ts";
import { A, SITES, testRegion, testSites } from "./country-sites.ts";

const { leafWith } = countryLeaves();

type App = { request: (path: string, init?: RequestInit) => Promise<Response> };

/** The town's map once every site's land is named, asked again every 20 ms for up to a minute. */
async function wholeMap(app: App, tries = 3000): Promise<{ res: Response; map: SiteCodes[] }> {
  const res = await app.request("/v1/game/country/towns/0/sitemap");
  if (res.status === 200 && res.headers.get("cache-control") === "public, max-age=60") {
    const map = readTownSiteMap(new Uint8Array(await res.arrayBuffer()));
    if (map === null) throw new Error("Not a town's map");
    return { res, map };
  }
  if (tries === 0) throw new Error(`The town's map never came whole (${res.status})`);
  await Bun.sleep(20);
  return wholeMap(app, tries - 1);
}

/** A town's map once it is answered, asked again every 20 ms for up to a minute. */
async function mapCame(app: App, town: number, tries = 3000): Promise<Response> {
  const res = await app.request(`/v1/game/country/towns/${town}/sitemap`);
  if (res.status === 200 || tries === 0) return res;
  await Bun.sleep(20);
  return mapCame(app, town, tries - 1);
}

/** Whether a town's lands list answers every site's land. */
const isWhole = (v: unknown): boolean =>
  typeof v === "object" &&
  v !== null &&
  "sites" in v &&
  Array.isArray(v.sites) &&
  v.sites.every((x: unknown) => typeof x === "object" && x !== null && "land" in x && x.land !== null);

/** Waits until the town's lands list names every site's land (every natural land made), asking every 20 ms for up to a minute. */
async function listWhole(app: App, tries = 3000): Promise<void> {
  const res = await app.request("/v1/game/country/towns/0/lands");
  if (res.status === 200 && isWhole(await res.json())) return;
  if (tries === 0) throw new Error("The town's list never came whole");
  await Bun.sleep(20);
  return listWhole(app, tries - 1);
}

/** A site as its town's map lays it (by its box's corner), and its codes as its land has them. */
function laid(map: readonly SiteCodes[], site: { x: number; y: number }, codes: Uint8Array) {
  const got = map.find((s) => s.x === site.x && s.y === site.y);
  return { got: got === undefined ? null : [...got.codes], want: [...codes] };
}

describe("a town's sites far out", () => {
  it("lays each site from its own land: a free one's natural land, a taken one's its claim's", async () => {
    const { leaf, app, call, settled } = leafWith(true);
    const first = await app.request("/v1/game/country/towns/0/sitemap");
    expect([first.status, first.headers.get("retry-after")]).toEqual([202, "2"]);
    const { map } = await wholeMap(app);
    const region = testRegion();
    for (const site of SITES) {
      const land = landOf(siteLand(region, site, homeRule()));
      const { got, want } = laid(map, site, siteCodes(land));
      expect(want.length).toBe(land.w * land.h);
      expect(got).toEqual(want);
    }
    // Gzipped for a browser that takes it: the same bytes.
    const plain = new Uint8Array(await (await app.request("/v1/game/country/towns/0/sitemap")).arrayBuffer());
    const zipped = await app.request("/v1/game/country/towns/0/sitemap", { headers: { "accept-encoding": "gzip" } });
    expect([zipped.headers.get("content-encoding"), zipped.headers.get("vary")]).toEqual(["gzip", "accept-encoding"]);
    expect(new Uint8Array(gunzipSync(new Uint8Array(await zipped.arrayBuffer())))).toEqual(plain);
    // Alice takes a home: its site is laid from her claim's land.
    await keep(leaf, alice, staged("gate"));
    expect((await call("alice", "GET", "/v1/game/me")).status).toBe(200);
    const taken = await settled("alice", "POST", "/v1/game/country/homes", { site: A.n });
    const id = String((await jsonOf(taken))["land"]);
    const text = await (await app.request(`/land/${id}`)).text();
    expect(landId(text)).toBe(id);
    const claimed = landFromRecord(text, id);
    if (claimed === null) throw new Error("Alice's land does not read");
    const after = await wholeMap(app);
    const { got, want } = laid(after.map, A, siteCodes(claimed));
    expect(got).toEqual(want);
  }, 120_000);

  it("is made once for a town and its list, whoever asks at once: fifty askers, one making, every other told when to ask again", async () => {
    const made = { maps: 0 };
    const counted = () =>
      Effect.map(testSites(), (w) => ({
        ...w,
        siteMap: (sites: Parameters<typeof w.siteMap>[0]) => {
          made.maps++;
          return w.siteMap(sites);
        },
      }));
    const { app } = leafWith(true, undefined, undefined, { sites: counted });
    // Every site's land made first, so the town's list stands still.
    await wholeMap(app);
    made.maps = 0;
    // The list changes (a home taken) or not, a second making only follows a change: none here.
    const again = await Promise.all(Array.from({ length: 50 }, () => app.request("/v1/game/country/towns/0/sitemap")));
    expect(new Set(again.map((r) => r.status))).toEqual(new Set([200]));
    expect(made.maps).toBe(0);
  }, 120_000);

  it("is made once when fifty ask at once before it is made: one making, the rest told to ask again", async () => {
    const made = { maps: 0 };
    const counted = () =>
      Effect.map(testSites(), (w) => ({
        ...w,
        siteMap: (sites: Parameters<typeof w.siteMap>[0]) => {
          made.maps++;
          return w.siteMap(sites);
        },
      }));
    const { app } = leafWith(true, undefined, undefined, { sites: counted });
    // The town's sites and every natural land made (the lands list whole), its map not asked for yet.
    await listWhole(app);
    const first = await Promise.all(Array.from({ length: 50 }, () => app.request("/v1/game/country/towns/0/sitemap")));
    await wholeMap(app);
    expect(made.maps).toBe(1);
    expect(first.every((r) => r.status === 202 || r.status === 200)).toBe(true);
    expect(first.find((r) => r.status === 202)?.headers.get("retry-after")).toBe("2");
  }, 120_000);

  it("is held for good for the capital, and for the four other towns asked for last and no others: ten towns asked, the capital's held, the first other made again when asked again, the last not", async () => {
    const made = { maps: 0 };
    const counted = () =>
      Effect.map(testSites(), (w) => ({
        ...w,
        siteMap: (sites: Parameters<typeof w.siteMap>[0]) => {
          made.maps++;
          return w.siteMap(sites);
        },
        // Towns but the capital with no sites as outposts: each one's map made at once.
        outposts: () => Effect.succeed({ sites: [] }),
      }));
    const { app } = leafWith(true, undefined, undefined, { sites: counted });
    await listWhole(app);
    const towns = Array.from({ length: 10 }, (_, k) => k);
    for (const town of towns) {
      // oxlint-disable-next-line no-await-in-loop -- one town after another, so the last asked are known
      expect((await mapCame(app, town)).status).toBe(200);
    }
    expect(made.maps).toBe(10);
    // The last four are held: asked again, nothing is made.
    for (const town of towns.slice(-4)) {
      // oxlint-disable-next-line no-await-in-loop -- as above
      expect((await app.request(`/v1/game/country/towns/${town}/sitemap`)).status).toBe(200);
    }
    expect(made.maps).toBe(10);
    // The capital's is held for good, though asked first: asked again, nothing is made.
    expect((await app.request("/v1/game/country/towns/0/sitemap")).status).toBe(200);
    expect(made.maps).toBe(10);
    // The first other town's was let go: asked again, it is coming, and made again.
    expect((await app.request("/v1/game/country/towns/1/sitemap")).status).toBe(202);
    expect((await mapCame(app, 1)).status).toBe(200);
    expect(made.maps).toBe(11);
  }, 120_000);

  it("is nothing while the country is shut", async () => {
    const { app } = leafWith(false);
    const shut = await app.request("/v1/game/country/towns/0/sitemap");
    expect([shut.status, await shut.json()]).toEqual([404, { code: "not_found", message: "No such route" }]);
  });

  it("is none for a town the plan has none of", async () => {
    const { app } = leafWith(true);
    const none = await app.request(`/v1/game/country/towns/${TOWNS}/sitemap`);
    expect([none.status, await none.json()]).toEqual([404, { code: "no_such_town", message: "No such town" }]);
  });
});

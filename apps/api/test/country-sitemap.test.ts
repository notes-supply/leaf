/**
 * A town's sites far out, each from its own land (`country/sitemap-route.ts`,
 * `GET /v1/game/country/towns/:town/sitemap`): every site its lands list names laid over the box they
 * cover, each tile as a far rung draws it from the site's land's record (its plots, redwoods, stream);
 * a taken site's from its claim's land; gzipped for a browser that takes it; coming while the town's
 * sites are worked out; nothing while the country is shut.
 */
import { describe, expect, it } from "bun:test";
import { gunzipSync } from "node:zlib";

import { homeRule, readTownSiteMap, SITE, siteCodes, siteLand, type TownSiteMap } from "@sequoia-leaf/country";
import { landFromRecord, landOf } from "@sequoia-leaf/factory";
import { staged } from "@sequoia-leaf/factory/test/yards.ts";

import { landId } from "../src/play/lands.ts";
import { alice, countryLeaves, jsonOf, keep } from "./country-leaf.ts";
import { A, SITES, testRegion } from "./country-sites.ts";

const { leafWith } = countryLeaves();

type App = { request: (path: string, init?: RequestInit) => Promise<Response> };

/** The town's map once every site's land is named, asked again every 20 ms for up to a minute. */
async function wholeMap(app: App, tries = 3000): Promise<{ res: Response; map: TownSiteMap }> {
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

/** The tiles of a site's box where its land is not the country's, as its map has them and as its land has them. */
function laid(map: TownSiteMap, site: { x: number; y: number }, codes: Uint8Array, w: number) {
  const [got, want]: number[][] = [[], []];
  codes.forEach((c, k) => {
    if (c === SITE.country) return;
    const [i, j] = [k % w, Math.floor(k / w)];
    want.push(c);
    got.push(map.codes[(site.y - map.y0 + j) * map.w + (site.x - map.x0 + i)] ?? -1);
  });
  return { got, want };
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
      const { got, want } = laid(map, site, siteCodes(land), land.w);
      expect(want.length).toBeGreaterThan(0);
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
    const { got, want } = laid(after.map, A, siteCodes(claimed), claimed.w);
    expect(got).toEqual(want);
  }, 120_000);

  it("is nothing while the country is shut", async () => {
    const { app } = leafWith(false);
    const shut = await app.request("/v1/game/country/towns/0/sitemap");
    expect([shut.status, await shut.json()]).toEqual([404, { code: "not_found", message: "No such route" }]);
  });
});

/**
 * A town's sites far out, each drawn from its own land (`docs/COUNTRY.md` 11; `packages/country`
 * `sitemap.ts`): `GET /v1/game/country/towns/<town>/sitemap`, with no sign-in. The sites its lands list
 * names (a taken site's claim's land, a free site's natural land), each a byte a tile of what a far
 * rung draws of it (its cleared and wild plots, its redwoods, its stream and fords), laid together over
 * the box they cover, as bytes; gzipped for a browser that takes gzip. Kept by anybody a minute, ten
 * seconds while some site's natural land is not made yet (that site is the country's till then);
 * `202` while the town's sites are being worked out; nothing while the country is shut.
 *
 * Made once for the town's list as it stands (each site and its land's record), a site at a time with
 * the thread given back between, and made again only when the list changes (a site taken or let go,
 * a natural land made).
 */
import { promisify } from "node:util";
import { gzip } from "node:zlib";

import { type SiteCodes, siteCodes, townSiteMap } from "@sequoia-leaf/country";
import { landFromRecord } from "@sequoia-leaf/factory";
import { Effect, Layer } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

import { LandRecords } from "../play/lands.ts";
import { Claims } from "./claims.ts";
import { NaturalLands, townSites } from "./natural.ts";
import { takesGzip } from "./route.ts";
import type { SiteBox } from "./site-work.ts";
import { CountrySites } from "./sites.ts";

const zip = promisify(gzip);

/** A town's map as made for its list (`key`), and gzipped once asked for so. */
interface Made {
  readonly key: string;
  readonly bytes: Uint8Array;
  zipped: Uint8Array | null;
  readonly whole: boolean;
}

/** A town's sites and their lands' records: each site's box and its record's id, null where its natural land is not made yet. */
type Listed = readonly { readonly box: SiteBox; readonly land: string | null }[];

/** The route, where the country is open; nothing where it is shut. */
export const SiteMapRoute = Layer.unwrap(
  Effect.gen(function* () {
    const sites = yield* CountrySites;
    if (sites === null) return Layer.empty;
    const [claims, natural, records] = [yield* Claims, yield* NaturalLands, yield* LandRecords];
    const maps = new Map<number, Made>();

    /** Each listed site's codes, from its land's record, a site at a time; a site whose record Leaf lacks or that does not read is the country's. */
    const compose = (listed: Listed) =>
      Effect.gen(function* () {
        const ids = listed.flatMap((l) => (l.land === null ? [] : [l.land]));
        const named = yield* records.named(ids);
        const texts = "records" in named ? named.records : new Map<string, string>();
        const out: SiteCodes[] = [];
        for (const { box, land: id } of listed) {
          const text = id === null ? undefined : texts.get(id);
          const land = text === undefined || id === null ? null : landFromRecord(text, id);
          if (land !== null) out.push({ x: box.x, y: box.y, w: land.w, h: land.h, codes: siteCodes(land) });
          yield* Effect.yieldNow;
        }
        return townSiteMap(out);
      });

    const answer = Effect.gen(function* () {
      const { town: raw = "" } = yield* HttpRouter.params;
      if (!/^\d{1,4}$/.test(raw)) return none();
      const town = Number(raw);
      const asked = yield* townSites(sites, town);
      const ready = yield* natural.of(town);
      if (asked.is === "coming") return coming(asked.seconds);
      const taken = new Map((yield* claims.ofTown(town)).map((c) => [c.site, c.landId]));
      const listed: Listed = asked.value.map((box) => ({
        box,
        land: taken.get(box.site) ?? ready.get(box.site) ?? null,
      }));
      const key = listed.map((l) => `${l.box.site}:${l.land ?? ""}`).join(",");
      let kept = maps.get(town);
      if (kept?.key !== key) {
        kept = { key, bytes: yield* compose(listed), zipped: null, whole: listed.every((l) => l.land !== null) };
        maps.set(town, kept);
      }
      const takes = (yield* HttpServerRequest.HttpServerRequest).headers["accept-encoding"] ?? "";
      const headers = { "cache-control": `public, max-age=${kept.whole ? 60 : 10}`, vary: "accept-encoding" };
      if (!takesGzip(takes)) return HttpServerResponse.uint8Array(kept.bytes, { contentType: OCTETS, headers });
      kept.zipped ??= new Uint8Array(yield* Effect.promise(() => zip(kept.bytes)));
      return HttpServerResponse.uint8Array(kept.zipped, {
        contentType: OCTETS,
        headers: { ...headers, "content-encoding": "gzip" },
      });
    });
    return Layer.effectDiscard(
      Effect.flatMap(HttpRouter.HttpRouter, (router) =>
        router.add("GET", "/v1/game/country/towns/:town/sitemap", answer),
      ),
    );
  }),
);

const OCTETS = "application/octet-stream";

/** A town the plan has none of. */
const none = () =>
  HttpServerResponse.jsonUnsafe(
    { code: "no_such_town", message: "No such town" },
    { status: 404, headers: { "cache-control": "no-store" } },
  );

/** The town's sites still being worked out: asked again then. */
const coming = (seconds: number) =>
  HttpServerResponse.jsonUnsafe(
    { code: "coming", message: `This is being worked out. Ask again in ${seconds} seconds.`, seconds },
    { status: 202, headers: { "retry-after": String(seconds), "cache-control": "no-store" } },
  );

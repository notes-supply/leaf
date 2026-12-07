/**
 * A town's sites far out, each drawn from its own land (`docs/COUNTRY.md` 11; `packages/country`
 * `sitemap.ts`): `GET /v1/game/country/towns/<town>/sitemap`, with no sign-in. The sites its lands list
 * names (a taken site's claim's land, a free site's natural land), each a byte a tile of what a far
 * rung draws of it (its cleared and wild plots, its redwoods, its stream and fords), laid together over
 * the box they cover, as bytes; gzipped for a browser that takes gzip. Kept by anybody a minute;
 * `202` while the town's sites or their natural lands are being worked out and none was made before;
 * nothing while the country is shut.
 *
 * Made once for the town's whole list as it stands (each site and its land's record), on the sites'
 * thread (`sites.ts`, `siteMap`; each site's codes kept there by record, so a list that changed by a site
 * costs that site's): whoever asks while it is made is served the last one made, or answered `202`
 * with when to ask again before there is one, and nobody else reads a record or makes it. Made again
 * when the list changes (a site taken or let go), at most once in `REMAKE_MS`. One map is held for
 * each of the few towns asked for last (`SITE_MAPS_KEPT`), by the sites' service alone; gzipped once,
 * off the thread, for as long as it is held.
 */
import { promisify } from "node:util";
import { gzip } from "node:zlib";

import { TOWNS } from "@sequoia-leaf/country";
import { Clock, Effect, Layer } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

import { LandRecords } from "../play/lands.ts";
import { Claims } from "./claims.ts";
import { NaturalLands, townSites } from "./natural.ts";
import { takesGzip } from "./route.ts";
import type { SiteBox } from "./site-work.ts";
import { CountrySites, type SiteMapAnswer, type Sites } from "./sites.ts";

const zip = promisify(gzip);

/** A town's sites and their lands' records: each site's box and its record's id, null where its natural land is not made yet. */
type Listed = readonly { readonly box: SiteBox; readonly land: string | null }[];

/** The route, where the country is open; nothing where it is shut. */
export const SiteMapRoute = Layer.unwrap(
  Effect.gen(function* () {
    const sites = yield* CountrySites;
    if (sites === null) return Layer.empty;
    const [claims, natural, records] = [yield* Claims, yield* NaturalLands, yield* LandRecords];
    /** Each map gzipped once, by the map: whoever asks while it is being zipped waits on the one zipping. */
    const zipped = new WeakMap<Uint8Array, Promise<Uint8Array>>();
    const zippedOf = (bytes: Uint8Array): Promise<Uint8Array> => {
      const had = zipped.get(bytes);
      if (had !== undefined) return had;
      const made = zip(bytes).then((b) => new Uint8Array(b));
      zipped.set(bytes, made);
      return made;
    };

    const maps = townMaps(sites, claims, natural, records);

    /** A map's bytes as a browser takes them: gzipped where it takes gzip, kept a minute if it is its list's own, ten seconds if not. */
    const served = (bytes: Uint8Array, current: boolean) =>
      Effect.gen(function* () {
        const takes = (yield* HttpServerRequest.HttpServerRequest).headers["accept-encoding"] ?? "";
        const headers = { "cache-control": `public, max-age=${current ? 60 : 10}`, vary: "accept-encoding" };
        if (!takesGzip(takes)) return HttpServerResponse.uint8Array(bytes, { contentType: OCTETS, headers });
        return HttpServerResponse.uint8Array(yield* Effect.promise(() => zippedOf(bytes)), {
          contentType: OCTETS,
          headers: { ...headers, "content-encoding": "gzip" },
        });
      });

    const answer = Effect.gen(function* () {
      const { town: raw = "" } = yield* HttpRouter.params;
      const town = /^\d{1,4}$/.test(raw) ? Number(raw) : TOWNS;
      if (town >= TOWNS) return none();
      const map = yield* maps.of(town);
      return map.is === "map" ? yield* served(map.bytes, map.current) : coming(map.seconds);
    });
    return Layer.effectDiscard(
      Effect.flatMap(HttpRouter.HttpRouter, (router) =>
        router.add("GET", "/v1/game/country/towns/:town/sitemap", answer),
      ),
    );
  }),
);

/**
 * A town's map far out as its list stands (`Sites.siteMap`): its sites and their lands' records (a
 * taken site's its claim's, a free one's its natural land), made on the sites' thread once the list is
 * whole. What the route serves (`SiteMapRoute`), and what Leaf makes ahead from its start (`warm.ts`).
 */
export function townMaps(
  sites: Sites,
  claims: Claims["Service"],
  natural: NaturalLands["Service"],
  records: LandRecords["Service"],
) {
  /** The listed sites' records, as the sites' thread makes a map from them: read only by the one making it, `READ_AT_ONCE` at a time with the thread given back between. */
  const recordsOf = (listed: Listed) =>
    Effect.gen(function* () {
      const ids = listed.flatMap((l) => (l.land === null ? [] : [l.land]));
      const texts = new Map<string, string>();
      for (let k = 0; k < ids.length; k += READ_AT_ONCE) {
        const named = yield* records.named(ids.slice(k, k + READ_AT_ONCE));
        if ("records" in named) for (const [id, text] of named.records) texts.set(id, text);
        yield* Effect.yieldNow;
      }
      return listed.flatMap(({ box, land: id }) => {
        const text = id === null ? undefined : texts.get(id);
        return id === null || text === undefined ? [] : [{ x: box.x, y: box.y, id, text }];
      });
    });

  /** A town's list as it stands: each of its sites with its land's record, a taken site's its claim's. */
  const listedOf = (town: number, boxes: readonly SiteBox[]) =>
    Effect.gen(function* () {
      const ready = yield* natural.of(town);
      const taken = new Map((yield* claims.ofTown(town)).map((c) => [c.site, c.landId]));
      return boxes.map((box) => ({ box, land: taken.get(box.site) ?? ready.get(box.site) ?? null }));
    });

  return {
    /** The town's map, or when to ask again: coming while its sites are worked out, or before a map is made. */
    of: (town: number) =>
      Effect.gen(function* (): Effect.fn.Return<SiteMapAnswer> {
        const asked = yield* townSites(sites, town);
        if (asked.is === "coming") return asked;
        const listed = yield* listedOf(town, asked.value);
        return yield* sites.siteMap(town, keyOf(listed), {
          whole: listed.every((l) => l.land !== null),
          now: yield* Clock.currentTimeMillis,
          records: recordsOf(listed),
        });
      }),
  };
}

/** A town's list as one key: each site and its land's record. */
const keyOf = (listed: Listed): string => listed.map((l) => `${l.box.site}:${l.land ?? ""}`).join(",");

const OCTETS = "application/octet-stream";
/** Records read at a time while a map is made, the serving thread given back between: about 400 KB of text. */
const READ_AT_ONCE = 25;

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

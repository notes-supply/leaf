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
 * when the list changes (a site taken or let go), at most once in `REMAKE_MS`. Gzipped once, off the
 * thread.
 */
import { promisify } from "node:util";
import { gzip } from "node:zlib";

import { Clock, Effect, Layer } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

import { LandRecords } from "../play/lands.ts";
import { Claims } from "./claims.ts";
import { NaturalLands, townSites } from "./natural.ts";
import { takesGzip } from "./route.ts";
import type { SiteBox } from "./site-work.ts";
import { ASK_AGAIN, CountrySites } from "./sites.ts";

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

    /** Each town's map last made, its list's key and when: served while a new one is made, and kept a while before one is. */
    const last = new Map<number, { readonly bytes: Uint8Array; readonly key: string; readonly at: number }>();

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

    /**
     * The map to serve for a town's list (`key`), and whether it is the list's own: made only for a whole
     * list (every natural land made) and again at most once in `REMAKE_MS`, the last one made served
     * meanwhile; none before there is one, with when to ask again.
     */
    const mapOf = (town: number, listed: Listed) =>
      Effect.gen(function* () {
        const key = keyOf(listed);
        const now = yield* Clock.currentTimeMillis;
        const had = last.get(town);
        if (had?.key === key) return own(had.bytes);
        if (!makeNow(listed, had, now)) return had === undefined ? askAgain(ASK_AGAIN) : old(had);
        const made = yield* sites.siteMap(town, key, recordsOf(listed));
        if (made.is === "coming") return had === undefined ? askAgain(made.seconds) : old(had);
        last.set(town, { bytes: made.value, key, at: now });
        return own(made.value);
      });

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
      if (!/^\d{1,4}$/.test(raw)) return none();
      const town = Number(raw);
      const asked = yield* townSites(sites, town);
      if (asked.is === "coming") return coming(asked.seconds);
      const map = yield* mapOf(town, yield* listedOf(town, asked.value));
      return map.is === "map" ? yield* served(map.bytes, map.current) : coming(map.seconds);
    });
    return Layer.effectDiscard(
      Effect.flatMap(HttpRouter.HttpRouter, (router) =>
        router.add("GET", "/v1/game/country/towns/:town/sitemap", answer),
      ),
    );
  }),
);

/** The map to serve for a town's list, its own or the last one made; or when to ask again before there is one. */
type Mapped =
  | { readonly is: "map"; readonly bytes: Uint8Array; readonly current: boolean }
  | { readonly is: "coming"; readonly seconds: number };

/** A town's list as one key: each site and its land's record. */
const keyOf = (listed: Listed): string => listed.map((l) => `${l.box.site}:${l.land ?? ""}`).join(",");

/** Whether a town's map is made for its list now: only a whole list, and not within `REMAKE_MS` of the last making. */
const makeNow = (listed: Listed, had: { readonly at: number } | undefined, now: number): boolean =>
  listed.every((l) => l.land !== null) && (had === undefined || now - had.at >= REMAKE_MS);

/** The last map made, served while its list's own is not; its list's own; or when to ask again. */
const old = (had: { readonly bytes: Uint8Array }): Mapped => ({ is: "map", bytes: had.bytes, current: false });
const own = (bytes: Uint8Array): Mapped => ({ is: "map", bytes, current: true });
const askAgain = (seconds: number): Mapped => ({ is: "coming", seconds });

const OCTETS = "application/octet-stream";
/** Records read at a time while a map is made, the serving thread given back between: about 400 KB of text. */
const READ_AT_ONCE = 25;
/** The least time between two makings of one town's map, its list changed: a home taken a second makes one map in ten. */
const REMAKE_MS = 10_000;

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

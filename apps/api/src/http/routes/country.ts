/**
 * The country's routes (`docs/COUNTRY.md` 8, `country/homes.ts`): the sites of an open town a
 * player may take for a home, taking one, and the claims of a town. While the country is shut each
 * answers `404` (`country_shut`) and nothing is written. What is being worked out off the thread
 * that serves answers `202` with `Retry-After`, for the page to ask again then.
 */
import { promisify } from "node:util";
import { gzip } from "node:zlib";

import { Effect, Option } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import { HttpApiBuilder, HttpApiSchema } from "effect/http-api";

import { CurrentIdentity, LeafApi } from "../../api/api.ts";
import { CountryMissing, HomeRefused, Invalid, OutpostRefused, RouteRefused } from "../../api/errors.ts";
import { Claims } from "../../country/claims.ts";
import { type Coming, Homes, type Moving } from "../../country/homes.ts";
import { NaturalLands, townSites } from "../../country/natural.ts";
import type { OutpostRefusal } from "../../country/outpost-keeping.ts";
import type { Ends } from "../../country/route-keeping.ts";
import type { RoutesList } from "../../country/route-marks.ts";
import { takesGzip } from "../../country/route.ts";
import { CountrySites, type Sites } from "../../country/sites.ts";
import { standingOf } from "../../country/standing.ts";
import { type Still, Stills, STILLS_AT_ONCE, TAG } from "../../country/stills.ts";
import { GAMES } from "../../play/games.ts";
import { playingOf, unreadable } from "./shared.ts";

const shut = new CountryMissing({ code: "country_shut", message: "The country is not open yet" });

/** A town the route names, as the plan numbers them; none for a path that names none. */
const townOf = (raw: string) =>
  /^\d{1,4}$/.test(raw)
    ? Effect.succeed(Number(raw))
    : new CountryMissing({ code: "no_such_town", message: "No such town" });

/** Each home site of a town and its land's record: a taken site's claim's, a free site's natural land's (null until made). Kept a minute. */
const townLands =
  (sites: Sites | null, claims: Claims["Service"], natural: NaturalLands["Service"]) => (town: number) =>
    Effect.gen(function* () {
      if (sites === null) return yield* shut;
      // Its home sites where it is open for homes, its sites as outposts where it is open for those.
      const asked = yield* townSites(sites, town);
      // The town's sites still being worked out: asked again then, never an empty list kept a minute.
      const made = yield* natural.of(town);
      if (asked.is === "coming") return coming(asked);
      const taken = new Map((yield* claims.ofTown(town)).map((c) => [c.site, c.landId]));
      return HttpApiSchema.withHeaders({
        body: {
          town,
          sites: asked.value.map((b) => {
            const claimed = taken.get(b.site);
            return { site: b.site, land: claimed ?? made.get(b.site) ?? null, taken: claimed !== undefined };
          }),
        },
        headers: { "cache-control": "public, max-age=60" },
      });
    });

/** Whether the player may move their home, as a page reads it (null: no home to move). */
const moveOf = (move: Moving | null) =>
  move === null
    ? null
    : move.allowed
      ? { allowed: true, code: null, message: null, from: null }
      : {
          allowed: false,
          code: move.code,
          message: move.message,
          from: move.from === null ? null : new Date(move.from).toISOString(),
        };

/** What is being worked out, with when to ask again. */
const coming = ({ seconds }: Coming) =>
  HttpApiSchema.withHeaders({
    body: { code: "coming" as const, message: `This is being worked out. Ask again in ${seconds} seconds.`, seconds },
    headers: { "retry-after": String(seconds) },
  });

export const GameCountryHandlers = HttpApiBuilder.group(LeafApi, "gameCountry", (handlers) =>
  Effect.gen(function* () {
    const homes = yield* Homes;
    return handlers
      .handle("homes", ({ params }) =>
        Effect.gen(function* () {
          const town = yield* townOf(params.town);
          const chosen = yield* homes.choices(playingOf(yield* CurrentIdentity), town);
          switch (chosen.is) {
            case "shut":
              return yield* shut;
            case "not_open":
              return yield* new HomeRefused({ code: "town_not_open", message: "That town is not open for homes" });
            case "unreadable":
              return yield* unreadable;
            case "coming":
              return coming(chosen);
            case "chosen":
              return { town, home: chosen.home, yard: chosen.yard, sites: chosen.sites, move: moveOf(chosen.move) };
          }
        }),
      )
      .handle("takeHome", ({ payload }) =>
        Effect.gen(function* () {
          const taken = yield* homes.take(playingOf(yield* CurrentIdentity), payload.site);
          switch (taken.is) {
            case "shut":
              return yield* shut;
            case "unreadable":
              return yield* unreadable;
            case "coming":
              return coming(taken);
            case "refused":
              return yield* taken.code === "no_such_site"
                ? new CountryMissing({ code: "no_such_site", message: taken.message })
                : new HomeRefused({ code: taken.code, message: taken.message });
            case "taken":
              return { site: taken.claim.site, town: taken.claim.town, land: taken.claim.landId, rev: taken.rev };
          }
        }),
      )
      .handle("outposts", ({ params }) => outpostsOf(homes, params.town))
      .handle("places", () => placesOf(homes))
      .handle("takeOutpost", ({ payload }) => outpostTaken(homes, payload.site, payload.price))
      .handle("giveUpOutpost", ({ params }) => outpostGiven(homes, params.site))
      .handle("joinRoute", ({ payload }) => routeJoined(homes, payload))
      .handle("routeSends", ({ query }) => routeSends(homes, query))
      .handle("buyCart", ({ payload }) => cartBought(homes, payload.route, payload.price));
  }),
);

/** A route joined between two docks of the player's yards (`route-keeping.ts`). */
const routeJoined = (homes: Homes["Service"], ends: Ends) =>
  Effect.gen(function* () {
    const joined = yield* homes.joinRoute(playingOf(yield* CurrentIdentity), ends);
    switch (joined.is) {
      case "shut":
        return yield* shut;
      case "unreadable":
        return yield* unreadable;
      case "coming":
        return coming(joined);
      case "refused":
        return yield* new RouteRefused({ code: joined.code, message: joined.message });
      case "joined":
        return { route: joined.route, dock: joined.dock, length: joined.length, rev: joined.rev };
    }
  });

/** The route of a name (`Route.id`) bought another cart, at the price the page showed. */
const cartBought = (homes: Homes["Service"], route: number, asked: number) =>
  Effect.gen(function* () {
    const bought = yield* homes.buyCart(playingOf(yield* CurrentIdentity), route, asked);
    switch (bought.is) {
      case "shut":
        return yield* shut;
      case "unreadable":
        return yield* unreadable;
      case "refused":
        return yield* new RouteRefused({ code: bought.code, message: bought.message });
      case "bought":
        return { carts: bought.carts, rev: bought.rev };
    }
  });

/** A whole number of a query, 0 up to `most`, or none. */
const wholeOf = (text: string, most: number): number | null =>
  /^(0|[1-9]\d{0,9})$/.test(text) && Number(text) <= most ? Number(text) : null;

/** Where a loading dock may send (`route-keeping.ts`), the dock named by its yard (`home`, or a site) and its tile. */
const routeSends = (
  homes: Homes["Service"],
  query: { readonly from: string; readonly x: string; readonly y: string },
) =>
  Effect.gen(function* () {
    const site = query.from === "home" ? null : wholeOf(query.from, 0xffffffff);
    if (site === null && query.from !== "home")
      return yield* new Invalid({ code: "invalid_site", message: 'Name the yard as "home" or its site' });
    const [x, y] = [wholeOf(query.x, 0xffff), wholeOf(query.y, 0xffff)];
    if (x === null || y === null)
      return yield* new Invalid({ code: "invalid_place", message: "Name the loading dock's tile by its x and y" });
    const sends = yield* homes.routeSends(playingOf(yield* CurrentIdentity), site, { x, y });
    switch (sends.is) {
      case "shut":
        return yield* shut;
      case "unreadable":
        return yield* unreadable;
      case "coming":
        return coming(sends);
      case "refused":
        return yield* new RouteRefused({ code: sends.code, message: sends.message });
      case "sends":
        return { carries: sends.carries, refused: sends.refused, yards: sends.yards };
    }
  });

/** An outpost refused as the page is told it: no such site `404`, else `409` with its code. */
const outpostNo = (no: OutpostRefusal) =>
  no.code === "no_such_site"
    ? new CountryMissing({ code: "no_such_site", message: no.message })
    : new OutpostRefused({ code: no.code, message: no.message });

/** A town's home sites as outposts (`outpost-keeping.ts`). */
const outpostsOf = (homes: Homes["Service"], townText: string) =>
  Effect.gen(function* () {
    const town = yield* townOf(townText);
    const chosen = yield* homes.outposts(playingOf(yield* CurrentIdentity), town);
    switch (chosen.is) {
      case "shut":
        return yield* shut;
      case "not_open":
        return yield* new OutpostRefused({ code: "town_not_open", message: "That town takes no outposts" });
      case "unreadable":
        return yield* unreadable;
      case "coming":
        return coming(chosen);
      case "chosen":
        return { town, sites: chosen.sites, price: chosen.price, refused: chosen.refused };
    }
  });

/** Your places: the home and each outpost, with the drive to each from the home's gate. */
const placesOf = (homes: Homes["Service"]) =>
  Effect.gen(function* () {
    const got = yield* homes.places(playingOf(yield* CurrentIdentity));
    switch (got.is) {
      case "shut":
        return yield* shut;
      case "unreadable":
        return yield* unreadable;
      case "coming":
        return coming(got);
      case "places":
        return { places: got.places };
    }
  });

/** An outpost taken at the price the page was shown, or as taken already. */
const outpostTaken = (homes: Homes["Service"], site: number, asked: number) =>
  Effect.gen(function* () {
    const taken = yield* homes.takeOutpost(playingOf(yield* CurrentIdentity), site, asked);
    switch (taken.is) {
      case "shut":
        return yield* shut;
      case "unreadable":
        return yield* unreadable;
      case "coming":
        return coming(taken);
      case "refused":
        return yield* outpostNo(taken);
      case "taken":
        return { site: taken.claim.site, town: taken.claim.town, land: taken.claim.landId, rev: taken.rev };
    }
  });

/** An outpost given up. */
const outpostGiven = (homes: Homes["Service"], siteText: string) =>
  Effect.gen(function* () {
    if (!/^(0|[1-9]\d{0,14})$/.test(siteText))
      return yield* new CountryMissing({ code: "no_such_site", message: "No such site" });
    const given = yield* homes.giveUpOutpost(playingOf(yield* CurrentIdentity), Number(siteText));
    switch (given.is) {
      case "shut":
        return yield* shut;
      case "unreadable":
        return yield* unreadable;
      case "refused":
        return yield* outpostNo(given);
      case "given":
        return { rev: given.rev };
    }
  });

/** How long a browser keeps a still: a page asks again each minute, with the tag it holds. */
const STILL_KEPT_FOR = "public, max-age=10";
/** A site as a path or a list names it: a number as one is written, with no 0 before it. */
const SITE = /^(0|[1-9]\d{0,14})$/;
/** A still's tag (`tagOf`) as its `ETag`. */
const etagOf = (tag: string): string => `"${tag}"`;
/** A still's JSON with what goes beside it, its site written as a number. */
const stillJson = ({ site, kind, land, rev, tag, json }: Still, rules?: string): string =>
  `{"site":${site},"kind":"${kind}","land":${JSON.stringify(land)},"rev":${rev},"tag":"${tag}",${rules === undefined ? "" : `"rules":${JSON.stringify(rules)},`}"state":${json}}`;

/**
 * A site's still (`country/stills.ts`), its JSON made once for each revision and sent as it is; `304`
 * to a page that asks with the tag it holds (`If-None-Match`).
 */
const oneStill = (stills: Stills["Service"], rules: string) => (params: { readonly site: string }) =>
  Effect.gen(function* () {
    if (!SITE.test(params.site)) return yield* new CountryMissing({ code: "no_such_site", message: "No such site" });
    const request = yield* HttpServerRequest.HttpServerRequest;
    const held = (request.headers["if-none-match"] ?? "").replace(/^"(.*)"$/, "$1");
    // Asked fresh (`Cache-Control: no-cache`, a page whose watch has just begun): the yard as kept now, kept by no browser.
    const fresh = /no-cache/.test(request.headers["cache-control"] ?? "");
    const asked = yield* stills.still(Number(params.site), TAG.test(held) ? held : null, fresh);
    const kept = fresh ? "no-store" : STILL_KEPT_FOR;
    switch (asked.is) {
      case "shut":
        return yield* shut;
      case "none":
        return yield* new CountryMissing({ code: "no_such_claim", message: "No yard stands on that site" });
      case "missing":
        return yield* new CountryMissing({ code: "no_such_yard", message: "The yard on that site cannot be found" });
      case "same":
        return HttpServerResponse.empty({
          status: 304,
          headers: { etag: etagOf(asked.tag), "cache-control": kept },
        });
      case "still":
        return HttpServerResponse.text(stillJson(asked.still, rules), {
          contentType: "application/json",
          headers: { etag: etagOf(asked.still.tag), "cache-control": kept },
        });
    }
  });

/**
 * The stills of several sites at once (`sites`, at most `STILLS_AT_ONCE`, each with the tag the page
 * holds in `held`, empty for none): each a still, the same, or none, in the order asked.
 */
const manyStills =
  (stills: Stills["Service"], rules: string) =>
  (query: { readonly sites: string; readonly held?: string | undefined }) =>
    Effect.gen(function* () {
      const sites = query.sites.split(",");
      const held = query.held === undefined ? [] : query.held.split(",");
      // A tag held that is not one of Leaf's (from before a deploy, say) is a miss for its site.
      const fine = sites.length <= STILLS_AT_ONCE && sites.every((s) => SITE.test(s));
      if (!fine || (held.length > 0 && held.length !== sites.length))
        return yield* new Invalid({
          code: "invalid_sites",
          message: `Ask for at most ${STILLS_AT_ONCE} sites, as sites=<id>,<id> and held=<tag or nothing>,...`,
        });
      const parts: string[] = [];
      for (const [k, written] of sites.entries()) {
        const site = Number(written);
        const tag = held[k] ?? "";
        const asked = yield* stills.still(site, TAG.test(tag) ? tag : null);
        if (asked.is === "shut") return yield* shut;
        if (asked.is === "none" || asked.is === "missing") parts.push(`{"site":${site},"none":true}`);
        else if (asked.is === "same") parts.push(`{"site":${site},"tag":"${asked.tag}","same":true}`);
        else parts.push(stillJson(asked.still));
      }
      return HttpServerResponse.text(`{"rules":${JSON.stringify(rules)},"stills":[${parts.join(",")}]}`, {
        contentType: "application/json",
        headers: { "cache-control": STILL_KEPT_FOR },
      });
    });

/** How long a browser keeps the list of routes: a page asks again each minute, with the tag it holds. */
const ROUTES_KEPT_FOR = "public, max-age=10";

const zip = promisify(gzip);

/**
 * The list of routes as it is sent, for its tag: its bytes, and those gzipped, each made once a tag
 * whoever asks (everybody at once on launch day), the zipping off the serving thread (`zlib`'s own).
 */
function listAnswers(): (list: RoutesList) => { readonly bytes: Uint8Array; readonly zipped: Promise<Uint8Array> } {
  const kept: { now: { tag: string; bytes: Uint8Array; zipped: Promise<Uint8Array> } | null } = { now: null };
  return (list) => {
    if (kept.now?.tag !== list.tag) {
      const bytes = new TextEncoder().encode(list.json);
      kept.now = { tag: list.tag, bytes, zipped: zip(bytes).then((b) => new Uint8Array(b)) };
    }
    return kept.now;
  };
}

/**
 * Every cart route in the country as the marks were last made (`Homes.routes`): `304` to a page asking
 * with the tag it holds; gzipped to a browser that takes gzip (2,400 routes, 439 KB, go as 48 KB).
 */
const routesList = (homes: Homes["Service"], answers: ReturnType<typeof listAnswers>) =>
  Effect.gen(function* () {
    const list = yield* homes.routes;
    if ("is" in list) return yield* shut;
    const request = yield* HttpServerRequest.HttpServerRequest;
    // A weak tag on both the gzip and the plain answer (the same list either way); taken back weak or strong, as a proxy in front of Leaf may hand it on.
    const held = (request.headers["if-none-match"] ?? "").replace(/^W\//, "").replace(/^"(.*)"$/, "$1");
    const headers = { etag: `W/${etagOf(list.tag)}`, "cache-control": ROUTES_KEPT_FOR, vary: "accept-encoding" };
    if (held === list.tag) return HttpServerResponse.empty({ status: 304, headers });
    const sent = answers(list);
    return takesGzip(request.headers["accept-encoding"] ?? "")
      ? HttpServerResponse.uint8Array(yield* Effect.promise(() => sent.zipped), {
          contentType: "application/json",
          headers: { ...headers, "content-encoding": "gzip" },
        })
      : HttpServerResponse.uint8Array(sent.bytes, { contentType: "application/json", headers });
  });

export const CountryClaimsHandlers = HttpApiBuilder.group(LeafApi, "countryClaims", (handlers) =>
  Effect.gen(function* () {
    const homes = yield* Homes;
    const stills = yield* Stills;
    const lands = townLands(yield* CountrySites, yield* Claims, yield* NaturalLands);
    const answers = listAnswers();
    const { rules } = GAMES.works;
    return handlers
      .handle("lands", ({ params }) => Effect.flatMap(townOf(params.town), lands))
      .handle("still", ({ params }) => oneStill(stills, rules)(params))
      .handle("stills", ({ query }) => manyStills(stills, rules)(query))
      .handle("routes", () => routesList(homes, answers))
      .handle("landHome", ({ params }) =>
        Effect.gen(function* () {
          const found = yield* homes.onLand(params.land);
          if (!Option.isOption(found)) return yield* shut;
          if (Option.isNone(found))
            return yield* new CountryMissing({ code: "no_such_claim", message: "No yard stands on that land" });
          const { claim, name } = found.value;
          // Which of its player's yards stands there, as every read of a site's yard is told (`standing.ts`).
          const { site, kind } = standingOf(claim);
          const { town, x, y, w, h } = claim;
          return HttpApiSchema.withHeaders({
            body: { site, kind, town, x, y, w, h, gate: [claim.gateX, claim.gateY] as const, name },
            headers: { "cache-control": "public, max-age=5" },
          });
        }),
      )
      .handle("claims", ({ params }) =>
        Effect.gen(function* () {
          const town = yield* townOf(params.town);
          const claims = yield* homes.claims(town);
          if (!Array.isArray(claims)) return yield* shut;
          return HttpApiSchema.withHeaders({
            body: { town, claims },
            headers: { "cache-control": "public, max-age=5" },
          });
        }),
      );
  }),
);

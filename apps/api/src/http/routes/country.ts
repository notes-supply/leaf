/**
 * The country's routes (`docs/COUNTRY.md` 8, `country/homes.ts`): the sites of an open town a
 * player may take for a home, taking one, and the claims of a town. While the country is shut each
 * answers `404` (`country_shut`) and nothing is written. What is being worked out off the thread
 * that serves answers `202` with `Retry-After`, for the page to ask again then.
 */
import { Effect, Option } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import { HttpApiBuilder, HttpApiSchema } from "effect/http-api";

import { CurrentIdentity, LeafApi } from "../../api/api.ts";
import { CountryMissing, HomeRefused, Invalid } from "../../api/errors.ts";
import { type Coming, Homes, type Moving } from "../../country/homes.ts";
import { Stills, STILLS_AT_ONCE } from "../../country/stills.ts";
import { GAMES } from "../../play/games.ts";
import { playingOf, unreadable } from "./shared.ts";

const shut = new CountryMissing({ code: "country_shut", message: "The country is not open yet" });

/** A town the route names, as the plan numbers them; none for a path that names none. */
const townOf = (raw: string) =>
  /^\d{1,4}$/.test(raw)
    ? Effect.succeed(Number(raw))
    : new CountryMissing({ code: "no_such_town", message: "No such town" });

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
              return { town, home: chosen.home, sites: chosen.sites, move: moveOf(chosen.move) };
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
      );
  }),
);

/** How long a browser keeps a still: a page asks again each minute, with the revision it holds. */
const STILL_KEPT_FOR = "public, max-age=10";
/** A site as a path or a list names it. */
const SITE = /^\d{1,16}$/;
/** A still's revision as its `ETag`. */
const etagOf = (rev: number): string => `"r${rev}"`;

/**
 * A site's still (`country/stills.ts`), its JSON made once for each revision and sent as it is; `304`
 * to a page that asks with the revision it holds (`If-None-Match`).
 */
const oneStill = (stills: Stills["Service"], rules: string) => (params: { readonly site: string }) =>
  Effect.gen(function* () {
    if (!SITE.test(params.site)) return yield* new CountryMissing({ code: "no_such_site", message: "No such site" });
    const request = yield* HttpServerRequest.HttpServerRequest;
    const held = /^"r(\d{1,15})"$/.exec(request.headers["if-none-match"] ?? "")?.[1];
    const asked = yield* stills.still(Number(params.site), held === undefined ? null : Number(held));
    switch (asked.is) {
      case "shut":
        return yield* shut;
      case "none":
        return yield* new CountryMissing({ code: "no_such_claim", message: "No yard stands on that site" });
      case "same":
        return HttpServerResponse.empty({
          status: 304,
          headers: { etag: etagOf(asked.rev), "cache-control": STILL_KEPT_FOR },
        });
      case "still": {
        const { site, land, rev, json } = asked.still;
        const body = `{"site":${site},"land":${JSON.stringify(land)},"rev":${rev},"rules":${JSON.stringify(rules)},"state":${json}}`;
        return HttpServerResponse.text(body, {
          contentType: "application/json",
          headers: { etag: etagOf(rev), "cache-control": STILL_KEPT_FOR },
        });
      }
    }
  });

/**
 * The stills of several sites at once (`sites`, at most `STILLS_AT_ONCE`, each with the revision the
 * page holds in `revs`, empty for none): each a still, the same, or none, in the order asked.
 */
const manyStills =
  (stills: Stills["Service"], rules: string) =>
  (query: { readonly sites: string; readonly revs?: string | undefined }) =>
    Effect.gen(function* () {
      const sites = query.sites.split(",");
      const revs = query.revs === undefined ? [] : query.revs.split(",");
      const fine =
        sites.length <= STILLS_AT_ONCE &&
        sites.every((s) => SITE.test(s)) &&
        revs.every((r) => r === "" || SITE.test(r));
      if (!fine || (revs.length > 0 && revs.length !== sites.length))
        return yield* new Invalid({
          code: "invalid_sites",
          message: `Ask for at most ${STILLS_AT_ONCE} sites, as sites=<id>,<id> and revs=<rev or nothing>,...`,
        });
      const parts: string[] = [];
      for (const [k, site] of sites.entries()) {
        const rev = revs[k] ?? "";
        const asked = yield* stills.still(Number(site), rev === "" ? null : Number(rev));
        if (asked.is === "shut") return yield* shut;
        if (asked.is === "none") parts.push(`{"site":${site},"none":true}`);
        else if (asked.is === "same") parts.push(`{"site":${site},"rev":${asked.rev},"same":true}`);
        else {
          const { land, rev: at, json } = asked.still;
          parts.push(`{"site":${site},"land":${JSON.stringify(land)},"rev":${at},"state":${json}}`);
        }
      }
      return HttpServerResponse.text(`{"rules":${JSON.stringify(rules)},"stills":[${parts.join(",")}]}`, {
        contentType: "application/json",
        headers: { "cache-control": STILL_KEPT_FOR },
      });
    });

export const CountryClaimsHandlers = HttpApiBuilder.group(LeafApi, "countryClaims", (handlers) =>
  Effect.gen(function* () {
    const homes = yield* Homes;
    const stills = yield* Stills;
    const { rules } = GAMES.works;
    return handlers
      .handle("still", ({ params }) => oneStill(stills, rules)(params))
      .handle("stills", ({ query }) => manyStills(stills, rules)(query))
      .handle("landHome", ({ params }) =>
        Effect.gen(function* () {
          const found = yield* homes.onLand(params.land);
          if (!Option.isOption(found)) return yield* shut;
          if (Option.isNone(found))
            return yield* new CountryMissing({ code: "no_such_claim", message: "No home stands on that land" });
          const { claim, name } = found.value;
          const { site, kind, town, x, y, w, h } = claim;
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

/**
 * The country's routes (`docs/COUNTRY.md` 8, `country/homes.ts`): the sites of an open town a
 * player may take for a home, taking one, and the claims of a town. While the country is shut each
 * answers `404` (`country_shut`) and nothing is written. What is being worked out off the thread
 * that serves answers `202` with `Retry-After`, for the page to ask again then.
 */
import { Effect, Option } from "effect";
import { HttpApiBuilder, HttpApiSchema } from "effect/http-api";

import { CurrentIdentity, LeafApi } from "../../api/api.ts";
import { CountryMissing, HomeRefused } from "../../api/errors.ts";
import { type Coming, Homes, type Moving } from "../../country/homes.ts";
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

export const CountryClaimsHandlers = HttpApiBuilder.group(LeafApi, "countryClaims", (handlers) =>
  Effect.gen(function* () {
    const homes = yield* Homes;
    return handlers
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

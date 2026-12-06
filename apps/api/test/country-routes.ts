/**
 * The play server's routes for the Works' page in the country: the site a member's yard was last
 * placed on (`stage-site.ts`), and a stand-in for Leaf's list of a town's sites' lands.
 *
 * The stand-in is for the tours, for Leaf's list of a town's sites' lands until Leaf serves it: the map's
 * builder's route, by its contract (the comment on #446). `GET /v1/game/country/towns/:town/lands`
 * answers `{ sites: [{ site, land, taken }] }`, kept by a browser for a minute: each home site of the
 * capital, or of a town open for outposts, with its claim's land record if it is taken, else its
 * natural land's (the land its rule makes with no yard), null until that is made.
 *
 * The first ask of a town starts making its sites' natural lands on the sites' thread, one after
 * another, each kept in the land records as Leaf will keep them, so `GET /land/<id>` gives it. A page
 * shows nothing of a site until then, and asks again. Nothing here is served by the guild's Leaf.
 */
import { Effect, Layer } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

import { Claims } from "../src/country/claims.ts";
import type { SiteBox } from "../src/country/site-work.ts";
import { CountrySites } from "../src/country/sites.ts";
import { LandRecords } from "../src/play/lands.ts";
import { lastPlaced } from "./stage-site.ts";

/** Runs an effect in the play server's Leaf. */
type Run = <A>(effect: Effect.Effect<A, unknown, Claims | LandRecords>) => Promise<A>;

/** A town's list, or null for none: the country shut, or no such town. */
const listed = (town: number) =>
  Effect.gen(function* () {
    const country = yield* CountrySites;
    if (country === null || !Number.isInteger(town)) return null;
    const asked = town === 0 ? yield* country.homes(0) : yield* country.outposts(town);
    if (asked.is !== "kept") return { sites: [] as readonly SiteBox[], taken: new Map<number, string>() };
    const claims = yield* (yield* Claims).ofTown(town);
    return { sites: asked.value, taken: new Map(claims.map((c) => [c.site, c.landId])) };
  });

/** The list's route, answered in `run`'s Leaf at `now`. */
function standInLands(run: Run, now: () => number) {
  /** Each site's natural land's record, once made. */
  const made = new Map<number, string>();
  const started = new Set<number>();
  /** A town's sites' natural lands, made one after another and kept. */
  const making = (town: number, sites: readonly SiteBox[]) =>
    Effect.gen(function* () {
      const country = yield* CountrySites;
      const records = yield* LandRecords;
      for (const s of sites) {
        if (country === null) return;
        const m = town === 0 ? yield* country.land(s.site, []) : yield* country.outpostLand(s.site);
        if ("text" in m) made.set(s.site, yield* records.keep(m.text, now()));
      }
    });
  return HttpRouter.add(
    "GET",
    "/v1/game/country/towns/:town/lands",
    Effect.gen(function* () {
      const { town: said = "" } = yield* HttpRouter.params;
      const town = Number(said);
      const got = yield* Effect.promise(() => run(listed(town)));
      if (got === null) return HttpServerResponse.empty({ status: 404 });
      if (got.sites.length > 0 && !started.has(town)) {
        started.add(town);
        void run(making(town, got.sites));
      }
      const sites = got.sites.map((s) => {
        const taken = got.taken.get(s.site);
        return { site: s.site, land: taken ?? made.get(s.site) ?? null, taken: taken !== undefined };
      });
      return HttpServerResponse.jsonUnsafe({ sites }, { headers: { "cache-control": "public, max-age=60" } });
    }),
  );
}

/** The country's routes: `asking` says who a request is from, `run` runs in the play server's Leaf, at `now`. */
export const countryRoutes = (
  asking: (request: HttpServerRequest.HttpServerRequest) => { readonly id: string },
  run: Run,
  now: () => number,
) =>
  Layer.mergeAll(
    HttpRouter.add(
      "GET",
      "/test/play/works/site",
      Effect.gen(function* () {
        const site = lastPlaced.get(asking(yield* HttpServerRequest.HttpServerRequest).id);
        return site === undefined ? HttpServerResponse.empty({ status: 404 }) : HttpServerResponse.jsonUnsafe(site);
      }),
    ),
    standInLands(run, now),
  );

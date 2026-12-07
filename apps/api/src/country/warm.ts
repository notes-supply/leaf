/**
 * What a member's first minutes ask of the country, made ahead from Leaf's start while the country is
 * open (`docs/COUNTRY.md` 8): on a fiber of its own, never in the way of Leaf's start or its health,
 * the most wanted first. The capital first, as every new member chooses a home there: its home sites,
 * every site's natural land (`NaturalLands`, kept in the database, so a restart makes only what it has
 * not made), then its map far out (`townMaps`, kept for good); then every drive's ends; then each town
 * that takes outposts, the nearest the capital first: its natural lands, and its map for the
 * `SITE_MAPS_KEPT` nearest (the maps Leaf keeps besides the capital's). A member asking meanwhile is answered as before ("coming" while a thing
 * is worked out); what is made ahead is what they find already made. The log says each town's
 * (`country_warm`: the town, its sites, and how long its list, its lands and its map took).
 */
import { OPEN_TOWNS } from "@sequoia-leaf/country";
import { Clock, Context, Effect, Layer } from "effect";

import { LandRecords } from "../play/lands.ts";
import { Claims } from "./claims.ts";
import { NaturalLands, townSites } from "./natural.ts";
import { townMaps } from "./sitemap-route.ts";
import { type Asked, CountrySites, SITE_MAPS_KEPT, type Sites } from "./sites.ts";

/** How often the making ahead looks again at what it waits on (a town's lands, its map): a second. */
const LOOK_AGAIN = "1 second";

/** Whether Leaf makes the country ahead from its start: yes in production; a test says. */
export const WarmCountry = Context.Reference<boolean>("leaf/WarmCountry", { defaultValue: () => true });

/** Asks until the answer is kept, looking again as often as the sites say or a second. */
const kept = <A>(ask: Effect.Effect<Asked<A>>): Effect.Effect<A> =>
  Effect.gen(function* () {
    for (;;) {
      const got = yield* ask;
      if (got.is === "kept") return got.value;
      yield* Effect.sleep(`${Math.max(1, got.seconds)} seconds`);
    }
  });

/**
 * A town made ahead: its list, its natural lands (waited on until their making ends, every site made
 * or found it cannot be), and its map if it is one Leaf keeps (`map`); said in the log. A town whose
 * lands cannot all be made has no map, and is said with the sites it is missing and passed over.
 */
const warmTown = (
  sites: Sites,
  natural: NaturalLands["Service"],
  maps: ReturnType<typeof townMaps>,
  town: number,
  map: boolean,
) =>
  Effect.gen(function* () {
    const began = yield* Clock.currentTimeMillis;
    const boxes = yield* kept(townSites(sites, town));
    const listed = (yield* Clock.currentTimeMillis) - began;
    yield* natural.of(town);
    while (!natural.ended(town).done) yield* Effect.sleep(LOOK_AGAIN);
    const landed = (yield* Clock.currentTimeMillis) - began;
    const missing = boxes.filter((b) => natural.site(b.site) === undefined).map((b) => b.site);
    if (missing.length > 0) {
      yield* Effect.logWarning("country_warm_unmade").pipe(Effect.annotateLogs({ town, sites: boxes.length, missing }));
      return;
    }
    for (let made = !map; !made;) {
      const got = yield* maps.of(town);
      made = got.is === "map" && got.current;
      if (!made) yield* Effect.sleep(LOOK_AGAIN);
    }
    const mapped = map ? (yield* Clock.currentTimeMillis) - began : null;
    yield* Effect.logInfo("country_warm").pipe(
      Effect.annotateLogs({ town, sites: boxes.length, listed, landed, mapped }),
    );
  });

/**
 * The country made ahead: the towns open for homes first (their maps kept for good), then every
 * drive's ends, then each town that takes outposts, the nearest first: every one's natural lands, and
 * the maps of as many as Leaf keeps (`SITE_MAPS_KEPT`), not more to be let go.
 */
const warm = (sites: Sites, natural: NaturalLands["Service"], maps: ReturnType<typeof townMaps>) =>
  Effect.gen(function* () {
    for (const town of OPEN_TOWNS) yield* warmTown(sites, natural, maps, town, true);
    // Every drive's ends next, so each drive from a home is said at once.
    const began = yield* Clock.currentTimeMillis;
    const ends = yield* kept(sites.ends);
    yield* Effect.logInfo("country_warm_drives").pipe(
      Effect.annotateLogs({
        sites: ends.ends.size,
        leftOut: [...ends.leftOut],
        ms: (yield* Clock.currentTimeMillis) - began,
      }),
    );
    const towns = yield* kept(sites.outpostTowns);
    for (const [k, town] of towns.entries()) yield* warmTown(sites, natural, maps, town, k < SITE_MAPS_KEPT);
  });

/** The making ahead, begun as Leaf starts where the country is open; none where it is shut, or a test says not. */
export const CountryWarm = Layer.effectDiscard(
  Effect.gen(function* () {
    const sites = yield* CountrySites;
    if (sites === null || !(yield* WarmCountry)) return;
    const maps = townMaps(sites, yield* Claims, yield* NaturalLands, yield* LandRecords);
    const natural = yield* NaturalLands;
    yield* Effect.forkScoped(
      warm(sites, natural, maps).pipe(Effect.catchCause((cause) => Effect.logError("country_warm_failed", cause))),
    );
  }),
);

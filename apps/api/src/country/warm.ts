/**
 * What a member's first minutes ask of the country, made ahead from Leaf's start while the country is
 * open (`docs/COUNTRY.md` 8): on a fiber of its own, never in the way of Leaf's start or its health,
 * the most wanted first. The capital first, as every new member chooses a home there: its home sites,
 * every site's natural land (`NaturalLands`, kept in the database, so a restart makes only what it has
 * not made), then its map far out (`townMaps`); then each town that takes outposts the same way, the
 * nearest the capital first. A member asking meanwhile is answered as before ("coming" while a thing
 * is worked out); what is made ahead is what they find already made. The log says each town's
 * (`country_warm`: the town, its sites, and how long its list, its lands and its map took).
 */
import { OPEN_TOWNS } from "@sequoia-leaf/country";
import { Clock, Context, Effect, Layer } from "effect";

import { LandRecords } from "../play/lands.ts";
import { Claims } from "./claims.ts";
import { NaturalLands, townSites } from "./natural.ts";
import { townMaps } from "./sitemap-route.ts";
import { type Asked, CountrySites, type Sites } from "./sites.ts";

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

/** A town made ahead: its list, its natural lands, its map; said in the log. */
const warmTown = (sites: Sites, natural: NaturalLands["Service"], maps: ReturnType<typeof townMaps>, town: number) =>
  Effect.gen(function* () {
    const began = yield* Clock.currentTimeMillis;
    const boxes = yield* kept(townSites(sites, town));
    const listed = (yield* Clock.currentTimeMillis) - began;
    while ((yield* natural.of(town)).size < boxes.length) yield* Effect.sleep(LOOK_AGAIN);
    const landed = (yield* Clock.currentTimeMillis) - began;
    for (;;) {
      const map = yield* maps.of(town);
      if (map.is === "map" && map.current) break;
      yield* Effect.sleep(LOOK_AGAIN);
    }
    const mapped = (yield* Clock.currentTimeMillis) - began;
    yield* Effect.logInfo("country_warm").pipe(
      Effect.annotateLogs({ town, sites: boxes.length, listed, landed, mapped }),
    );
  });

/** The country made ahead: the towns open for homes first, then those that take outposts, the nearest first. */
const warm = (sites: Sites, natural: NaturalLands["Service"], maps: ReturnType<typeof townMaps>) =>
  Effect.gen(function* () {
    for (const town of OPEN_TOWNS) yield* warmTown(sites, natural, maps, town);
    // Every drive's ends next, so each drive from a home is said at once.
    const began = yield* Clock.currentTimeMillis;
    const ends = yield* kept(sites.ends);
    yield* Effect.logInfo("country_warm_drives").pipe(
      Effect.annotateLogs({ sites: ends.ends.size, ms: (yield* Clock.currentTimeMillis) - began }),
    );
    for (const town of yield* kept(sites.outpostTowns)) yield* warmTown(sites, natural, maps, town);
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

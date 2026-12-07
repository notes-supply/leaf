import { BunHttpServer, BunServices } from "@effect/platform-bun";
import { Duration, Effect, Layer } from "effect";
import { SecureRandom } from "effect/crypto";
import { FetchHttpClient, HttpRouter } from "effect/http";

import { ActivityReport } from "./activity/report.ts";
import { Visits } from "./activity/visits.ts";
import { Identities } from "./auth/session.ts";
import { SignIns } from "./auth/sign-ins.ts";
import { Camps } from "./camps/store.ts";
import { AppConfig } from "./config.ts";
import { Claims } from "./country/claims.ts";
import { Homes } from "./country/homes.ts";
import { NaturalLands } from "./country/natural.ts";
import { countryPlanOf } from "./country/plan.ts";
import { PlanRoute } from "./country/route.ts";
import { SiteMapRoute } from "./country/sitemap-route.ts";
import { countrySitesOf } from "./country/sites.ts";
import { Stills } from "./country/stills.ts";
import { CountryWarm } from "./country/warm.ts";
import { Database } from "./db.ts";
import { Interactions } from "./discord/interactions.ts";
import { LeafRole } from "./discord/roles.ts";
import { Credits } from "./earning/run.ts";
import { Events } from "./events/store.ts";
import { Mojang } from "./game/mojang.ts";
import { PlayerNames } from "./game/names.ts";
import { Skins } from "./game/skins.ts";
import { ActivityRoutes } from "./http/activity.ts";
import { ApiRoutes, NotFound } from "./http/handlers.ts";
import { SafetyHeaders } from "./http/headers.ts";
import { Observed } from "./http/observe.ts";
import { Pages } from "./http/pages.ts";
import { SignInRoutes } from "./http/sign-in.ts";
import { OpenStreams } from "./http/streams.ts";
import { Ledger } from "./ledger/store.ts";
import { CountryRoom } from "./live/country.ts";
import { Live, LIVE_SOCKETS, LiveTuned } from "./live/live.ts";
import { LivePlayers } from "./live/players.ts";
import { LiveRoute } from "./live/route.ts";
import { Watchers } from "./live/watchers.ts";
import { Catchup } from "./play/catchup.ts";
import { Coins } from "./play/coins.ts";
import { RaidDepths } from "./play/depths.ts";
import { LandRoute } from "./play/land-route.ts";
import { LandRecords } from "./play/lands.ts";
import { PlayPace } from "./play/pace.ts";
import { Play } from "./play/service.ts";
import { PlayStore } from "./play/store.ts";
import { Logins } from "./players/logins.ts";
import { Purchases } from "./purchases/store.ts";
import { Quests } from "./quests/store.ts";
import { CallMembers } from "./sittings/members.ts";
import { Sittings } from "./sittings/service.ts";
import { Tallies } from "./tally/store.ts";

/**
 * Leaf's HTTP routes, the game's live connection, and the game's pages when there are any, with the
 * headers every answer carries. They need the services below.
 */
export const Routes = Layer.mergeAll(
  // Each answered request is counted, and 5xx and slow ones logged; the live connection counts its own.
  Layer.mergeAll(ApiRoutes, Pages, PlanRoute, SiteMapRoute, LandRoute, NotFound, SignInRoutes, ActivityRoutes).pipe(
    Layer.provide(Observed.layer),
  ),
  // What a member's first minutes ask of the country, made ahead from the start while it is open.
  CountryWarm,
  LiveRoute,
  SafetyHeaders,
).pipe(Layer.provide(Identities.layer));

/** Effect's router takes `/healthz/` for `/healthz` unless told otherwise; Leaf's routes are exact. */
export const routerConfig = { ignoreTrailingSlash: false };

/**
 * How long a request already being answered has to finish once Leaf stops; whatever is still open
 * then is closed. The server stops listening at once, and a proxy that sends this process a request
 * before it has exited gets no answer, so Leaf does not linger.
 */
const STOP_GRACE = Duration.millis(200);

/**
 * Leaf's farewell, when it stops, before the HTTP server underneath it does: every live player is
 * told Leaf is restarting (the server's own stop closes WebSockets with no word of why), and every
 * event stream ends, which would otherwise hold the server's stop up for all of `STOP_GRACE`. Their
 * clients reconnect, to the next Leaf.
 */
const Farewell = Layer.effectDiscard(
  Effect.gen(function* () {
    const live = yield* Live;
    const streams = yield* OpenStreams;
    yield* Effect.addFinalizer(() => Effect.andThen(live.farewell, streams.end));
  }),
);

/**
 * Leaf served by Bun, as production and the tests both serve it: its routes and any `extra`, live
 * connections and all. The farewell sits on top of the server, so that when it stops, live players
 * and event streams are seen off first, and the server's own stop has only requests in flight to
 * wait for, for at most `STOP_GRACE`.
 */
export const serveLeaf = (options: {
  readonly port: number;
  readonly hostname?: string;
  readonly extra?: Layer.Layer<never, never, HttpRouter.HttpRouter>;
}) =>
  Farewell.pipe(
    Layer.provideMerge(
      HttpRouter.serve(Layer.mergeAll(Routes, options.extra ?? Layer.empty), {
        routerConfig,
        disableLogger: true,
      }).pipe(
        Layer.provideMerge(
          BunHttpServer.layer({
            port: options.port,
            ...(options.hostname === undefined ? {} : { hostname: options.hostname }),
            // No route reads more than a save's body; Leaf refuses anything near this itself.
            maxRequestBodySize: 1024 * 1024,
            // Seconds. An event stream writes a keep-alive every 20, well inside this.
            idleTimeout: 60,
            gracefulShutdownTimeout: STOP_GRACE,
            websocket: LIVE_SOCKETS,
          }),
        ),
      ),
    ),
  );

/**
 * Leaf's stores: who signs in as whom (`Logins`), the ledger, the events and the quests, what the game keeps (the games' states and
 * Coins among them), who played it, and the requests the backend buys with Leaf, on whichever
 * database is provided. Skins and names come
 * from whichever Mojang is.
 */
export const Stores = Layer.mergeAll(
  Quests.layer,
  ActivityReport.layer.pipe(Layer.provideMerge(Visits.layer)),
  Skins.layer,
  Tallies.layer,
  Camps.layer,
  PlayStore.layer,
  LandRecords.layer,
  Claims.layer,
  RaidDepths.layer,
  PlayPace.layer,
  Coins.layer,
  Purchases.layer,
  SignIns.layer,
  LeafRole.layer,
).pipe(
  Layer.provideMerge(PlayerNames.layer),
  Layer.provideMerge(Events.layer),
  Layer.provideMerge(Ledger.layer),
  Layer.provideMerge(Logins.layer),
);

/**
 * What Leaf reaches outside its own code (its settings, its database, Mojang, the network, the
 * machine's dice and its processes), the play service and the credit sync on the stores, and the live rooms, which the routes serve and
 * the server's farewell closes, and which write who is in them into the stores' presence and visits.
 */
/**
 * The play service: the games' states caught up on workers, off the thread that serves
 * (`LEAF_PLAY_WORKERS`). One layer, built once, which Homes asks too: a country change to a yard has the
 * play service bring it to now first (`throughNow`).
 */
const Playing = Play.layer.pipe(Layer.provide(Catchup));

export const Services = Layer.mergeAll(
  Playing,
  // The sittings ask Discord who is in a call before seating anyone at a call's sitting.
  Sittings.layer,
  Credits.layer,
  Live.layer.pipe(Layer.provide(LiveTuned)),
  // What the bot is asked on Discord: `/leaf`, and the Leaf role's buttons.
  Interactions.layer,
  // Homes in the country, while it is open: the choices, the takes, the claims and their marks.
  Homes.layer.pipe(Layer.provide(Playing), Layer.provide(NaturalLands.layer)),
  // The stills of yards in the country, for pages to draw neighbours' yards frozen.
  Stills.layer,
  // Every home site's natural land, made in the background while the country is open.
  NaturalLands.layer,
).pipe(
  // Shared between sittings and `/leaf` cards so both honour Discord's `/activity-instances` rate limits together.
  Layer.provideMerge(CallMembers.layer),
  Layer.provideMerge(Watchers.layer),
  Layer.provideMerge(LivePlayers.layer),
  Layer.provideMerge(CountryRoom.layer),
  // The country's plan, kept and served while the country is open; its sites, worked out on a thread of their own.
  Layer.provideMerge(countryPlanOf()),
  Layer.provideMerge(countrySitesOf()),
  Layer.provideMerge(Stores),
  Layer.provideMerge(Database),
  Layer.provide(Mojang.layer),
  Layer.provideMerge(SecureRandom.layerWebCrypto),
  Layer.provideMerge(BunServices.layer),
  Layer.provideMerge(FetchHttpClient.layer),
  Layer.provideMerge(AppConfig.layer),
);

import { BunHttpServer, BunServices } from "@effect/platform-bun";
import { Cause, Duration, Effect, Layer } from "effect";
import { SecureRandom } from "effect/crypto";
import { FetchHttpClient, HttpRouter } from "effect/http";

import { ActivityReport } from "./activity/report.ts";
import { Visits } from "./activity/visits.ts";
import { Identities } from "./auth/session.ts";
import { SignIns } from "./auth/sign-ins.ts";
import { Camps } from "./camps/store.ts";
import { AppConfig } from "./config.ts";
import { Database } from "./db.ts";
import { DiscordCritters } from "./discord/critters.ts";
import { Interactions } from "./discord/interactions.ts";
import { DiscordPulls } from "./discord/pulls.ts";
import { LeafRole } from "./discord/roles.ts";
import { DiscordTrades } from "./discord/trades.ts";
import { Renderer } from "./discord/videos.ts";
import { Credits } from "./earning/run.ts";
import { Events } from "./events/store.ts";
import { Feedback } from "./feedback/feedback.ts";
import { Mojang } from "./game/mojang.ts";
import { PlayerNames } from "./game/names.ts";
import { Skins } from "./game/skins.ts";
import { ActivityRoutes } from "./http/activity.ts";
import { ApiRoutes, NotFound } from "./http/handlers.ts";
import { SafetyHeaders } from "./http/headers.ts";
import { LandRoute } from "./http/lands.ts";
import { Observed } from "./http/observe.ts";
import { Pages } from "./http/pages.ts";
import { SignInRoutes } from "./http/sign-in.ts";
import { OpenStreams } from "./http/streams.ts";
import { Items } from "./items/store.ts";
import { Ledger } from "./ledger/store.ts";
import { Live, LIVE_SOCKETS, LiveTuned } from "./live/live.ts";
import { LivePlayers } from "./live/players.ts";
import { LiveRoute } from "./live/route.ts";
import { Watchers } from "./live/watchers.ts";
import { Asked } from "./play/asked.ts";
import { Catchup } from "./play/catchup.ts";
import { Coins } from "./play/coins.ts";
import { RaidDepths } from "./play/depths.ts";
import { Measurer } from "./play/measurer.ts";
import { PlayPace } from "./play/pace.ts";
import { Play } from "./play/service.ts";
import { PlayStore } from "./play/store.ts";
import { Logins } from "./players/logins.ts";
import { Purchases } from "./purchases/store.ts";
import { Quests } from "./quests/store.ts";
import { CallMembers } from "./sittings/members.ts";
import { Sittings } from "./sittings/service.ts";
import { Moderator } from "./talk/moderator.ts";
import { Talk } from "./talk/talk.ts";
import { Tallies } from "./tally/store.ts";
import { Tuning } from "./tuning/tuning.ts";
import { WorldClaims } from "./world/claims.ts";
import { Companies } from "./world/companies.ts";
import { WorldGrowth } from "./world/growth.ts";
import { TownOrders } from "./world/orders.ts";
import { PostRuns } from "./world/post.ts";
import { WorldRegions } from "./world/regions.ts";
import { Relays } from "./world/relay.ts";
import { Rides } from "./world/rides.ts";

export const Routes = Layer.mergeAll(
  Layer.mergeAll(ApiRoutes, Pages, LandRoute, NotFound, SignInRoutes, ActivityRoutes).pipe(
    Layer.provide(Observed.layer),
  ),
  LiveRoute,
  SafetyHeaders,
).pipe(Layer.provide(Identities.layer));

export const routerConfig = { ignoreTrailingSlash: false };

const STOP_GRACE = Duration.millis(200);

// The optimisation is optional. A failed hint mustn't prevent the socket
// farewell or the server coming up. No page or state travels in the log.
const handoff = <A>(work: Effect.Effect<A>) =>
  Effect.catchCause(work, (cause) =>
    Cause.hasInterruptsOnly(cause) ? Effect.interrupt : Effect.logWarning("works_handover_missed"),
  );

const Farewell = Layer.effectDiscard(
  Effect.gen(function* () {
    const live = yield* Live;
    const streams = yield* OpenStreams;
    const play = yield* Play;
    yield* Effect.forkScoped(handoff(play.resume));
    yield* Effect.addFinalizer(() =>
      Effect.all(
        [handoff(Effect.timeoutOption(play.handOver, STOP_GRACE)), Effect.andThen(live.farewell, streams.end)],
        { concurrency: "unbounded", discard: true },
      ),
    );
  }),
);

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
            maxRequestBodySize: 1024 * 1024,
            idleTimeout: 60,
            gracefulShutdownTimeout: STOP_GRACE,
            websocket: LIVE_SOCKETS,
          }),
        ),
      ),
    ),
  );

/** The world's claims, one store for the routes and the towns' post (`world/post.ts`). */
const Claims = WorldClaims.layer;
const Orders = TownOrders.layer.pipe(Layer.provide(Coins.layer));

export const Stores = Layer.mergeAll(
  Quests.layer,
  ActivityReport.layer.pipe(Layer.provideMerge(Visits.layer)),
  Skins.layer,
  Tallies.layer,
  Camps.layer,
  PlayStore.layer,
  RaidDepths.layer,
  PlayPace.layer,
  Asked.layer,
  Coins.layer,
  Purchases.layer,
  SignIns.layer,
  LeafRole.layer,
  Claims,
  Companies.layer,
  Orders,
  PostRuns.layer.pipe(Layer.provide([Coins.layer, Claims, Orders])),
  Rides.layer,
  Feedback.layer,
  Layer.mergeAll(Talk.layer, Moderator.layer, Items.layer).pipe(Layer.provideMerge(Tuning.layer)),
).pipe(
  Layer.provideMerge(WorldRegions.layer),
  Layer.provideMerge(PlayerNames.layer),
  Layer.provideMerge(Events.layer),
  Layer.provideMerge(Ledger.layer),
  Layer.provideMerge(Logins.layer),
);

const PlayLive = Play.layer.pipe(Layer.provide(Catchup));

export const Services = Layer.mergeAll(
  Relays.layer.pipe(Layer.provideMerge(PlayLive)),
  Sittings.layer,
  Credits.layer,
  Live.layer.pipe(Layer.provide(LiveTuned)),
  Interactions.layer.pipe(
    Layer.provide(
      Layer.mergeAll(DiscordPulls.layer, DiscordCritters.layer, DiscordTrades.layer).pipe(
        Layer.provide([PlayLive, Renderer.layer, Identities.layer]),
      ),
    ),
  ),
  WorldGrowth.layer,
  // A Works design measured off the thread that serves, one at a time (`play/measurer.ts`).
  Measurer.layer.pipe(Layer.provide(PlayLive)),
  // The same renderer draws the rate card's pictures as Leaf starts (`jobs.ts`).
  Renderer.layer,
).pipe(
  Layer.provideMerge(CallMembers.layer),
  Layer.provideMerge(Watchers.layer),
  Layer.provideMerge(LivePlayers.layer),
  Layer.provideMerge(Stores),
  Layer.provideMerge(Database),
  Layer.provide(Mojang.layer),
  Layer.provideMerge(SecureRandom.layerWebCrypto),
  Layer.provideMerge(BunServices.layer),
  Layer.provideMerge(FetchHttpClient.layer),
  Layer.provideMerge(AppConfig.layer),
);

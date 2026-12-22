import { Layer } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { LeafApi } from "../api/api.ts";
import { BackendLive, InternalHandlers, PurchaseBodyErrorsLive } from "./internal.ts";
import { GameAdminHandlers } from "./routes/admin.ts";
import { GameCampsHandlers } from "./routes/camps.ts";
import { GameFeedbackHandlers } from "./routes/feedback.ts";
import { GameItemsHandlers } from "./routes/items.ts";
import { GameLeafRoleHandlers } from "./routes/leaf-role.ts";
import { MeHandlers } from "./routes/me.ts";
import {
  BodyLimitLive,
  ClaimBodyErrorsLive,
  FeedbackBodyErrorsLive,
  GrantBodyErrorsLive,
  ItemBodyErrorsLive,
  MuteBodyErrorsLive,
  OutpostBodyErrorsLive,
  PageErrorBodyErrorsLive,
  PlayBodyErrorsLive,
  PlayerLive,
  PresenceBodyErrorsLive,
  RequestBodyErrorsLive,
  RerollBodyErrorsLive,
  SessionLive,
  TalkReportBodyErrorsLive,
  TradeBodyErrorsLive,
  TuningBodyErrorsLive,
  UnexpectedLive,
} from "./routes/middleware.ts";
import { GamePeopleHandlers } from "./routes/people.ts";
import { GamePlayHandlers } from "./routes/play.ts";
import { GamePresenceHandlers } from "./routes/presence.ts";
import { GameRaidHandlers } from "./routes/raid.ts";
import { GameReportsHandlers } from "./routes/reports.ts";
import { GameRequestsHandlers } from "./routes/requests.ts";
import { GameSittingsHandlers, SittingBodyErrorsLive } from "./routes/sittings.ts";
import { GameHelloHandlers, RatesHandlers, SystemHandlers } from "./routes/system.ts";
import { GameTalkHandlers } from "./routes/talk.ts";
import { GameTallyHandlers } from "./routes/tally.ts";
import { GameTradesHandlers } from "./routes/trades.ts";
import { GameTuningHandlers } from "./routes/tuning.ts";
import { GameWorldHandlers } from "./routes/world.ts";
import { EventTail, GuildFeed, OpenStreams } from "./streams.ts";

export const ApiRoutes = HttpApiBuilder.layer(LeafApi, { openapiPath: "/openapi.json" }).pipe(
  Layer.provide([
    SystemHandlers,
    RatesHandlers,
    MeHandlers,
    GameHelloHandlers,
    GameReportsHandlers,
    GamePeopleHandlers,
    GameLeafRoleHandlers,
    GamePresenceHandlers,
    GamePlayHandlers,
    GameRaidHandlers,
    GameSittingsHandlers,
    GameCampsHandlers,
    GameRequestsHandlers,
    GameTallyHandlers,
    GameAdminHandlers,
    GameTuningHandlers,
    GameTalkHandlers,
    GameFeedbackHandlers,
    GameItemsHandlers,
    GameTradesHandlers,
    GameWorldHandlers,
    InternalHandlers,
  ]),
  Layer.provide(GuildFeed.layer.pipe(Layer.provideMerge(EventTail.layer))),
  Layer.provideMerge(OpenStreams.layer),
  Layer.provide([
    SessionLive,
    PlayerLive,
    BodyLimitLive,
    RerollBodyErrorsLive,
    PresenceBodyErrorsLive,
    PlayBodyErrorsLive,
    SittingBodyErrorsLive,
    PageErrorBodyErrorsLive,
    RequestBodyErrorsLive,
    GrantBodyErrorsLive,
    ClaimBodyErrorsLive,
    OutpostBodyErrorsLive,
    TuningBodyErrorsLive,
    MuteBodyErrorsLive,
    TalkReportBodyErrorsLive,
    FeedbackBodyErrorsLive,
    ItemBodyErrorsLive,
    TradeBodyErrorsLive,
    BackendLive,
    PurchaseBodyErrorsLive,
    UnexpectedLive,
  ]),
);

const noKey = HttpServerResponse.jsonUnsafe(
  { code: "no_access", message: "You don’t have a key to this headquarters." },
  { status: 409 },
);

export const Fallbacks = Layer.mergeAll(
  HttpRouter.add(
    "POST",
    "/v1/game/world/keeper",
    HttpServerResponse.jsonUnsafe({ code: "shop_shut", message: "This shop is closed." }, { status: 400 }),
  ),
  HttpRouter.add("POST", "/v1/game/world/office", noKey),
  HttpRouter.add("GET", "/v1/game/world/companies", HttpServerResponse.jsonUnsafe({ companies: [] })),
  HttpRouter.add("POST", "/v1/game/world/companies", noKey),
  HttpRouter.add("GET", "/v1/game/world/companies/:id", noKey),
  HttpRouter.add("POST", "/v1/game/world/companies/:id/visit", noKey),
  HttpRouter.add(
    "POST",
    "/v1/game/world/post",
    HttpServerResponse.jsonUnsafe({
      refused: "retired",
      paid: 0,
      post: { sent: [], received: [], riding: null },
    }),
  ),
  HttpRouter.add(
    "*",
    "/*",
    HttpServerResponse.jsonUnsafe({ code: "not_found", message: "No such route" }, { status: 404 }),
  ),
);

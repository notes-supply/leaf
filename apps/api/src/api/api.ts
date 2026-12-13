import type { MinecraftId, PlayerId } from "@sequoia-leaf/core";
import { ENDLESS_WAYS } from "@sequoia-leaf/raid/content/endless.ts";
import { Context, Schema } from "effect";
import {
  HttpApi,
  HttpApiEndpoint,
  HttpApiGroup,
  HttpApiMiddleware,
  HttpApiSchema,
  HttpApiSecurity,
  OpenApi,
} from "effect/http-api";

import type { Asker } from "../backend/requests.ts";
import { FeedbackBody, FeedbackRead, FeedbackSent } from "../feedback/wire.ts";
import { OfferBody, OfferShown, TradeableShown, TradeShown, TradesShown } from "../trade/wire.ts";
import type { DiscordId } from "../wire.ts";
import { CompaniesListed, CompanyBody, CompanyFloor, CompanyRead, Visiting } from "./companies.ts";
import {
  BadOrigin,
  BodyTooLarge,
  ClaimRefused,
  CompanyRefused,
  FeedbackFull,
  GrantRefused,
  IdentityUnavailable,
  InternalError,
  Invalid,
  ItemRefused,
  MembersOnly,
  Missing,
  Moved,
  NotAMember,
  NotYou,
  NoYard,
  OutpostRefused,
  PostRefused,
  PurchaseRefused,
  Refused,
  RequestRefused,
  RequestsUnavailable,
  RequestUnknown,
  RoadRefused,
  SlowDown,
  StaffOnly,
  StateUnreadable,
  TradeRefused,
  Unauthorized,
  WorldMissing,
} from "./errors.ts";
import {
  ActivityReport,
  Banners,
  BuyBody,
  CampLiked,
  Camps,
  CampVisitors,
  CartsShown,
  CatchingUp,
  ClaimBody,
  Events,
  GameMe,
  GiftTold,
  GrantBody,
  Granted,
  GuildEvents,
  Health,
  Hello,
  ItemBought,
  ItemGrantBody,
  ItemGranted,
  ItemsShown,
  ItemsUnchanged,
  LeafRoleAnswer,
  Me,
  MuteBody,
  MuteShown,
  MyOutposts,
  MySite,
  OutpostBody,
  PageReportBody,
  Person,
  PlayBody,
  Played,
  PlayerLeaf,
  PlayShown,
  Png,
  PostBody,
  PostDone,
  PresenceBody,
  Present,
  PurchaseBody,
  PurchaseCancelled,
  Purchased,
  PurseBeside,
  Quests,
  RaidDepths,
  RaidHeld,
  Rates,
  RefundTold,
  RegionPicture,
  RegionText,
  RegionUnchanged,
  RequestBody,
  RequestMade,
  Requests,
  RerollBody,
  Rerolled,
  RideBody,
  RideKept,
  RidesShown,
  RoadAfterGift,
  RoadGiftBody,
  RoadsShown,
  Standings,
  TalkRead,
  TalkReportBody,
  TalkReported,
  TalkShown,
  Tally,
  ThanksShown,
  ThanksUnchanged,
  Titles,
  TownsShown,
  Tunings,
  TuningShown,
  WearBody,
  WorldRegionsShown,
  WorldShown,
  WorldYard,
  Worn,
  YardUnchanged,
} from "./schemas.ts";
import {
  CallBody,
  CallUnchecked,
  OpenBody,
  SittingMissing,
  SittingPlayed,
  SittingRead,
  SittingRecord,
  SittingRefused,
  SittingShown,
  SittingsListed,
  SittingUpdating,
} from "./sittings.ts";

export interface Identity {
  readonly playerId: PlayerId;
  readonly minecraft: MinecraftId | null;
  readonly discord: DiscordId | null;
  readonly via: "sequoia" | "discord";
  readonly linked: boolean;
  readonly askLink: boolean;
  readonly username: string;
  readonly guildRank: string | null;
  readonly admin: boolean;
  readonly asker: Asker | null;
}

export class CurrentIdentity extends Context.Service<CurrentIdentity, Identity>()("leaf/api/CurrentIdentity") {}

export const isGuest = (identity: Identity): boolean => identity.guildRank === null && !identity.admin;

export const SessionCookie = HttpApiSecurity.apiKey({ key: "seq_session", in: "cookie" });

export class Session extends HttpApiMiddleware.Service<Session, { provides: CurrentIdentity }>()("leaf/api/Session", {
  security: { bearer: HttpApiSecurity.bearer, cookie: SessionCookie },
  error: [Unauthorized, NotAMember, BadOrigin, IdentityUnavailable],
}) {}

export class Player extends HttpApiMiddleware.Service<Player, { provides: CurrentIdentity }>()("leaf/api/Player", {
  security: { bearer: HttpApiSecurity.bearer, cookie: SessionCookie },
  error: [Unauthorized, BadOrigin, IdentityUnavailable],
}) {}

export class Unexpected extends HttpApiMiddleware.Service<Unexpected>()("leaf/api/Unexpected", {
  error: InternalError,
}) {}

export class BodyLimit extends HttpApiMiddleware.Service<BodyLimit>()("leaf/api/BodyLimit", {
  error: BodyTooLarge,
}) {}

export class Backend extends HttpApiMiddleware.Service<Backend>()("leaf/api/Backend", {
  security: { bearer: HttpApiSecurity.bearer },
  error: Unauthorized,
}) {}

export class PurchaseBodyErrors extends HttpApiMiddleware.Service<PurchaseBodyErrors>()("leaf/api/PurchaseBodyErrors", {
  error: Invalid,
}) {}

export class RerollBodyErrors extends HttpApiMiddleware.Service<RerollBodyErrors>()("leaf/api/RerollBodyErrors", {
  error: Invalid,
}) {}

export class PlayBodyErrors extends HttpApiMiddleware.Service<PlayBodyErrors>()("leaf/api/PlayBodyErrors", {
  error: Invalid,
}) {}

export class CompanyBodyErrors extends HttpApiMiddleware.Service<CompanyBodyErrors>()("leaf/api/CompanyBodyErrors", {
  error: Invalid,
}) {}

export class SittingBodyErrors extends HttpApiMiddleware.Service<SittingBodyErrors>()("leaf/api/SittingBodyErrors", {
  error: Invalid,
}) {}

/** Answers a post command whose body is not `{ "from", "to", "n", "action", "box" }` with `invalid_post`. */
export class PostBodyErrors extends HttpApiMiddleware.Service<PostBodyErrors>()("leaf/api/PostBodyErrors", {
  error: Invalid,
}) {}

/** Answers a gift to a road whose body is not `{ "coins", "id" }` with `invalid_road_gift`. */
export class RoadGiftBodyErrors extends HttpApiMiddleware.Service<RoadGiftBodyErrors>()("leaf/api/RoadGiftBodyErrors", {
  error: Invalid,
}) {}

/** Answers an outpost take whose body is not `{ "site", "price" }` with `invalid_outpost`. */
export class OutpostBodyErrors extends HttpApiMiddleware.Service<OutpostBodyErrors>()("leaf/api/OutpostBodyErrors", {
  error: Invalid,
}) {}

/** Answers a claim whose body is not `{ "site" }` with `invalid_site`. */
export class ClaimBodyErrors extends HttpApiMiddleware.Service<ClaimBodyErrors>()("leaf/api/ClaimBodyErrors", {
  error: Invalid,
}) {}

export class RideBodyErrors extends HttpApiMiddleware.Service<RideBodyErrors>()("leaf/api/RideBodyErrors", {
  error: Invalid,
}) {}

export class RequestBodyErrors extends HttpApiMiddleware.Service<RequestBodyErrors>()("leaf/api/RequestBodyErrors", {
  error: Invalid,
}) {}

export class GrantBodyErrors extends HttpApiMiddleware.Service<GrantBodyErrors>()("leaf/api/GrantBodyErrors", {
  error: Invalid,
}) {}

/** Answers a tuning write whose body is not JSON with `invalid_tuning`; the name's Schema checks the rest. */
export class TuningBodyErrors extends HttpApiMiddleware.Service<TuningBodyErrors>()("leaf/api/TuningBodyErrors", {
  error: Invalid,
}) {}

export class MuteBodyErrors extends HttpApiMiddleware.Service<MuteBodyErrors>()("leaf/api/MuteBodyErrors", {
  error: Invalid,
}) {}

/** Answers an offer's body that does not decode with `invalid_offer`. */
export class TradeBodyErrors extends HttpApiMiddleware.Service<TradeBodyErrors>()("leaf/api/TradeBodyErrors", {
  error: Invalid,
}) {}

/** Answers an items body (a purchase, a wear, a grant) that does not decode with `invalid_item`. */
export class ItemBodyErrors extends HttpApiMiddleware.Service<ItemBodyErrors>()("leaf/api/ItemBodyErrors", {
  error: Invalid,
}) {}

export class TalkReportBodyErrors extends HttpApiMiddleware.Service<TalkReportBodyErrors>()(
  "leaf/api/TalkReportBodyErrors",
  { error: Invalid },
) {}

export class FeedbackBodyErrors extends HttpApiMiddleware.Service<FeedbackBodyErrors>()("leaf/api/FeedbackBodyErrors", {
  error: Invalid,
}) {}

export class PageErrorBodyErrors extends HttpApiMiddleware.Service<PageErrorBodyErrors>()(
  "leaf/api/PageErrorBodyErrors",
  {
    error: Invalid,
  },
) {}

export class PresenceBodyErrors extends HttpApiMiddleware.Service<PresenceBodyErrors>()("leaf/api/PresenceBodyErrors", {
  error: Invalid,
}) {}

const EventPosition = { after: Schema.optional(Schema.String) };

const EventStream = Schema.String.pipe(HttpApiSchema.asText({ contentType: "text/event-stream" }));

export class SystemApi extends HttpApiGroup.make("system", { topLevel: true }).add(
  HttpApiEndpoint.get("healthz", "/healthz", { success: Health }),
) {}

export class RatesApi extends HttpApiGroup.make("rates")
  .add(
    HttpApiEndpoint.get("rates", "/rates", {
      success: HttpApiSchema.WithHeaders(Rates, { "cache-control": Schema.String }),
    }),
  )
  .prefix("/v1") {}

export class MeApi extends HttpApiGroup.make("me")
  .add(
    HttpApiEndpoint.get("account", "/", { success: Me }),
    HttpApiEndpoint.get("quests", "/quests", { query: { sync: Schema.optional(Schema.String) }, success: Quests }),
    HttpApiEndpoint.post("reroll", "/quests/:id/reroll", {
      params: { id: Schema.String },
      payload: RerollBody,
      success: HttpApiSchema.WithHeaders(Rerolled, PurseBeside),
      error: [Invalid, Refused],
    }).middleware(RerollBodyErrors),
    HttpApiEndpoint.get("events", "/events", { query: EventPosition, success: Events, error: Invalid }),
    HttpApiEndpoint.get("stream", "/events/stream", { query: EventPosition, success: EventStream, error: Invalid }),
  )
  .middleware(Session)
  .prefix("/v1/me") {}

export class GameHelloApi extends HttpApiGroup.make("gameHello")
  .add(HttpApiEndpoint.get("hello", "/hello", { success: Hello }))
  .prefix("/v1/game") {}

export class GameReportsApi extends HttpApiGroup.make("gameReports")
  .add(
    HttpApiEndpoint.post("pageError", "/page-errors", {
      payload: PageReportBody,
      error: [Invalid, BadOrigin],
    }).middleware(PageErrorBodyErrors),
  )
  .prefix("/v1/game") {}

const GameParams = { game: Schema.String };

export class GamePeopleApi extends HttpApiGroup.make("gamePeople")
  .add(
    HttpApiEndpoint.get("me", "/me", { success: GameMe }),
    HttpApiEndpoint.get("titles", "/me/titles", { success: Titles }),
    HttpApiEndpoint.put("wearTitle", "/me/title/:id", {
      params: { id: Schema.String },
      success: Titles,
      error: Refused,
    }),
    HttpApiEndpoint.delete("noTitle", "/me/title", { success: Titles, error: Refused }),
    HttpApiEndpoint.get("skin", "/skins/:uuid", {
      params: { uuid: Schema.String },
      success: Png,
      error: [Invalid, Missing],
    }),
    HttpApiEndpoint.get("guildEvents", "/guild/events", {
      query: EventPosition,
      success: GuildEvents,
      error: [Invalid, MembersOnly],
    }),
    HttpApiEndpoint.get("guildStream", "/guild/events/stream", {
      query: EventPosition,
      success: EventStream,
      error: [Invalid, MembersOnly],
    }),
    HttpApiEndpoint.get("person", "/people/:player", {
      params: { player: Schema.String },
      success: Person,
      error: Missing,
    }),
    HttpApiEndpoint.get("banners", "/banners", { success: Banners }),
  )
  .middleware(Player)
  .prefix("/v1/game") {}

export class GameLeafRoleApi extends HttpApiGroup.make("gameLeafRole")
  .add(
    HttpApiEndpoint.put("leafRoleOn", "/me/leaf-role", { success: LeafRoleAnswer, error: Refused }),
    HttpApiEndpoint.delete("leafRoleOff", "/me/leaf-role", { success: LeafRoleAnswer, error: Refused }),
  )
  .middleware(Player)
  .prefix("/v1/game") {}

export class GamePresenceApi extends HttpApiGroup.make("gamePresence")
  .add(
    HttpApiEndpoint.put("presence", "/presence", {
      payload: PresenceBody,
      success: Present,
      error: Invalid,
    }).middleware(PresenceBodyErrors),
    HttpApiEndpoint.get("whoIsAbout", "/presence", { success: Present }),
  )
  .middleware(Player)
  .prefix("/v1/game") {}

export class GamePlayApi extends HttpApiGroup.make("gamePlay")
  .add(
    HttpApiEndpoint.get("play", "/play/:game", {
      params: GameParams,
      query: { differs: Schema.optional(Schema.String) },
      success: [PlayShown, CatchingUp],
      error: [Missing, StateUnreadable, NoYard],
    }),
    HttpApiEndpoint.post("command", "/play/:game", {
      params: GameParams,
      payload: PlayBody,
      success: Played,
      error: [Invalid, Missing, NotYou, Moved, StateUnreadable, SlowDown, NoYard],
    }).middleware(PlayBodyErrors),
    HttpApiEndpoint.get("standings", "/play/:game/standings", {
      params: GameParams,
      success: Standings,
      error: Missing,
    }),
    HttpApiEndpoint.get("visit", "/play/:game/of/:player", {
      params: { ...GameParams, player: Schema.String },
      success: [PlayShown, CatchingUp],
      error: [Missing, StateUnreadable, SlowDown],
    }),
  )
  .middleware(Player)
  .prefix("/v1/game") {}

const RaidPool = { pool: Schema.optional(Schema.Literals(["fair", "own"])) };

export class GameRaidApi extends HttpApiGroup.make("gameRaid")
  .add(
    HttpApiEndpoint.get("depths", "/raid/depths/:way/:span", {
      params: { way: Schema.Literals(ENDLESS_WAYS), span: Schema.Literals(["ever", "week"]) },
      query: RaidPool,
      success: RaidDepths,
    }),
    HttpApiEndpoint.get("held", "/raid/held", { query: RaidPool, success: RaidHeld }),
  )
  .middleware(Player)
  .prefix("/v1/game") {}

const SittingParams = { id: Schema.String };

export class GameSittingsApi extends HttpApiGroup.make("gameSittings")
  .add(
    HttpApiEndpoint.get("sittings", "/sittings", { success: SittingsListed }),
    HttpApiEndpoint.post("openSitting", "/sittings", {
      payload: OpenBody,
      success: SittingShown,
      error: [Invalid, NotYou, SittingRefused, SlowDown],
    }).middleware(SittingBodyErrors),
    HttpApiEndpoint.post("callSitting", "/sittings/call", {
      payload: CallBody,
      success: SittingShown,
      error: [Invalid, NotYou, SittingRefused, SittingUpdating, CallUnchecked, SlowDown],
    }).middleware(SittingBodyErrors),
    HttpApiEndpoint.get("sittingRecord", "/sittings/record", { success: SittingRecord }),
    HttpApiEndpoint.get("sitting", "/sittings/:id", {
      params: SittingParams,
      query: { rev: Schema.optional(Schema.String) },
      success: SittingRead,
      error: [SittingMissing, StateUnreadable, SittingUpdating],
    }),
    HttpApiEndpoint.post("sittingCommand", "/sittings/:id", {
      params: SittingParams,
      payload: PlayBody,
      success: SittingPlayed,
      error: [
        Invalid,
        NotYou,
        SittingMissing,
        StateUnreadable,
        SittingUpdating,
        SittingRefused,
        CallUnchecked,
        SlowDown,
      ],
    }).middleware(PlayBodyErrors),
  )
  .middleware(Player)
  .prefix("/v1/game") {}

const CampParams = { player: Schema.String };

export class GameCampsApi extends HttpApiGroup.make("gameCamps")
  .add(
    HttpApiEndpoint.get("camps", "/camps", { success: Camps }),
    HttpApiEndpoint.get("visitors", "/camps/visitors", { success: CampVisitors }),
    HttpApiEndpoint.put("like", "/camps/:player/like", {
      params: CampParams,
      success: CampLiked,
      error: [Invalid, Missing, Refused, SlowDown],
    }),
    HttpApiEndpoint.delete("unlike", "/camps/:player/like", {
      params: CampParams,
      success: CampLiked,
      error: [Invalid, Missing, Refused, SlowDown],
    }),
  )
  .middleware(Player)
  .prefix("/v1/game") {}

export class GameRequestsApi extends HttpApiGroup.make("gameRequests")
  .add(
    HttpApiEndpoint.get("requests", "/requests", {
      success: Requests,
      error: [MembersOnly, RequestRefused, RequestsUnavailable],
    }),
    HttpApiEndpoint.post("request", "/requests", {
      payload: RequestBody,
      success: HttpApiSchema.WithHeaders(RequestMade, PurseBeside),
      error: [Invalid, MembersOnly, RequestRefused, RequestsUnavailable, RequestUnknown],
    }).middleware(RequestBodyErrors),
  )
  .middleware(Player)
  .prefix("/v1/game") {}

export class GameTallyApi extends HttpApiGroup.make("gameTally")
  .add(
    HttpApiEndpoint.get("tally", "/tally/:board/:period", {
      params: { board: Schema.String, period: Schema.String },
      success: Tally,
      error: Missing,
    }),
  )
  .middleware(Player)
  .prefix("/v1/game") {}

export class GameAdminApi extends HttpApiGroup.make("gameAdmin")
  .add(
    HttpApiEndpoint.get("activity", "/activity", {
      query: { days: Schema.optional(Schema.String) },
      success: ActivityReport,
      error: [Invalid, StaffOnly],
    }),
    HttpApiEndpoint.post("grant", "/grants", {
      payload: GrantBody,
      success: Granted,
      error: [Invalid, StaffOnly, Missing, GrantRefused, StateUnreadable, SlowDown],
    }).middleware(GrantBodyErrors),
  )
  .middleware(Player)
  .prefix("/v1/game/admin") {}

/** Runtime data (`tuning/tuning.ts`): read, replaced whole, or put back to the default. Staff only. */
export class GameTuningApi extends HttpApiGroup.make("gameTuning")
  .add(
    HttpApiEndpoint.get("tunings", "/tuning", { success: Tunings, error: StaffOnly }),
    HttpApiEndpoint.put("tune", "/tuning/:name", {
      params: { name: Schema.String },
      payload: Schema.Unknown,
      success: TuningShown,
      error: [Invalid, StaffOnly, Missing],
    }).middleware(TuningBodyErrors),
    HttpApiEndpoint.delete("untune", "/tuning/:name", {
      params: { name: Schema.String },
      success: TuningShown,
      error: [Invalid, StaffOnly, Missing],
    }),
  )
  .middleware(Player)
  .prefix("/v1/game/admin") {}

/** Talk in the live rooms, outside the socket: a player's report of a line, and the staff's reading and mutes. */
export class GameTalkApi extends HttpApiGroup.make("gameTalk")
  .add(
    HttpApiEndpoint.post("report", "/talk/reports", {
      payload: TalkReportBody,
      success: TalkReported,
      error: [Invalid, Missing],
    }).middleware(TalkReportBodyErrors),
    HttpApiEndpoint.get("talkShown", "/talk", { success: TalkShown }),
    HttpApiEndpoint.get("talkRead", "/admin/talk", {
      query: { player: Schema.optional(Schema.String) },
      success: TalkRead,
      error: [Invalid, StaffOnly],
    }),
    HttpApiEndpoint.put("mute", "/admin/mutes/:player", {
      params: { player: Schema.String },
      payload: MuteBody,
      success: MuteShown,
      error: [Invalid, StaffOnly],
    }).middleware(MuteBodyErrors),
    HttpApiEndpoint.delete("unmute", "/admin/mutes/:player", {
      params: { player: Schema.String },
      success: MuteShown,
      error: [Invalid, StaffOnly],
    }),
  )
  .middleware(Player)
  .prefix("/v1/game") {}

/** "Tell us what broke": a member's message from a page, and the staff's reading of them, newest first. */
export class GameFeedbackApi extends HttpApiGroup.make("gameFeedback")
  .add(
    HttpApiEndpoint.post("feedback", "/feedback", {
      payload: FeedbackBody,
      success: FeedbackSent,
      error: [Invalid, MembersOnly, FeedbackFull],
    }).middleware(FeedbackBodyErrors),
    HttpApiEndpoint.get("feedbackRead", "/admin/feedback", {
      query: { before: Schema.optional(Schema.String) },
      success: FeedbackRead,
      error: [Invalid, StaffOnly],
    }),
  )
  .middleware(Player)
  .prefix("/v1/game") {}

/** Items players buy with Leaf (`items/`): what there is and what they hold, a purchase, what they wear, and staff's grants. */
export class GameItemsApi extends HttpApiGroup.make("gameItems")
  .add(
    HttpApiEndpoint.get("items", "/items", { success: [ItemsShown, ItemsUnchanged] }),
    HttpApiEndpoint.post("buy", "/items/buy", {
      payload: BuyBody,
      success: ItemBought,
      error: [Invalid, Missing, MembersOnly, ItemRefused],
    }).middleware(ItemBodyErrors),
    HttpApiEndpoint.put("wear", "/items/worn", {
      payload: WearBody,
      success: Worn,
      error: [Invalid, ItemRefused],
    }).middleware(ItemBodyErrors),
    HttpApiEndpoint.post("grantItem", "/admin/items/grants", {
      payload: ItemGrantBody,
      success: ItemGranted,
      error: [Invalid, StaffOnly, Missing],
    }).middleware(ItemBodyErrors),
  )
  .middleware(Player)
  .prefix("/v1/game") {}

const OfferParams = { offer: Schema.String };

/**
 * Critters trades (`trade/`): the caller's offers waiting each way, those ended lately, and their trades; an offer
 * made; and one accepted (the trade), declined or withdrawn. Shut by tuning (`trade.open`), only reads and ends work.
 */
export class GameTradesApi extends HttpApiGroup.make("gameTrades")
  .add(
    HttpApiEndpoint.get("trades", "/trades", { success: TradesShown }),
    HttpApiEndpoint.get("tradeable", "/trades/with/:player", {
      params: { player: Schema.String },
      success: TradeableShown,
      error: [Missing, TradeRefused, StateUnreadable],
    }),
    HttpApiEndpoint.post("offer", "/trades", {
      payload: OfferBody,
      success: OfferShown,
      error: [Invalid, TradeRefused, StateUnreadable],
    }).middleware(TradeBodyErrors),
    HttpApiEndpoint.post("accept", "/trades/:offer/accept", {
      params: OfferParams,
      success: TradeShown,
      error: [Missing, TradeRefused, StateUnreadable],
    }),
    HttpApiEndpoint.post("decline", "/trades/:offer/decline", {
      params: OfferParams,
      success: OfferShown,
      error: [Missing, TradeRefused],
    }),
    HttpApiEndpoint.post("withdraw", "/trades/:offer/withdraw", {
      params: OfferParams,
      success: OfferShown,
      error: [Missing, TradeRefused],
    }),
  )
  .middleware(Player)
  .prefix("/v1/game") {}

const KeyParams = { key: Schema.String };

export class InternalApi extends HttpApiGroup.make("internal")
  .add(
    HttpApiEndpoint.get("leaf", "/players/:player/leaf", {
      params: { player: Schema.String },
      success: PlayerLeaf,
      error: Invalid,
    }),
    HttpApiEndpoint.put("buy", "/purchases/:key", {
      params: KeyParams,
      payload: PurchaseBody,
      success: Purchased,
      error: [Invalid, PurchaseRefused],
    }).middleware(PurchaseBodyErrors),
    HttpApiEndpoint.delete("cancel", "/purchases/:key", {
      params: KeyParams,
      success: PurchaseCancelled,
      error: Invalid,
    }),
  )
  .middleware(Backend)
  .prefix("/internal/v1") {}

/**
 * The world's home sites while it is open (`WORLD_OPEN`): who holds which, the caller's own taken,
 * moved or given up, and the yard on a held site as it was kept; its regions as it grows, each's file
 * and pictures; and every member's carts on the roads to the towns. Shut, every route is `404` `world_shut`.
 */
export class GameWorldApi extends HttpApiGroup.make("gameWorld")
  .add(
    HttpApiEndpoint.get("world", "/world", {
      success: HttpApiSchema.WithHeaders(WorldShown, PurseBeside),
      error: WorldMissing,
    }),
    HttpApiEndpoint.get("companies", "/world/companies", {
      success: CompaniesListed,
      error: [WorldMissing, SlowDown],
    }),
    HttpApiEndpoint.get("headquarters", "/world/companies/:id", {
      params: { id: Schema.String },
      query: { differs: Schema.optional(Schema.String) },
      success: CompanyRead,
      error: [WorldMissing, CompanyRefused, SlowDown],
    }),
    HttpApiEndpoint.post("visitCompany", "/world/companies/:id/visit", {
      params: { id: Schema.String },
      payload: Visiting,
      success: CompanyFloor,
      error: [Invalid, WorldMissing, CompanyRefused, SlowDown],
    }).middleware(CompanyBodyErrors),
    HttpApiEndpoint.post("company", "/world/companies", {
      payload: CompanyBody,
      success: CompanyRead,
      error: [Invalid, WorldMissing, CompanyRefused, SlowDown],
    }).middleware(CompanyBodyErrors),
    HttpApiEndpoint.post("claim", "/world/claim", {
      payload: ClaimBody,
      success: MySite,
      error: [Invalid, WorldMissing, ClaimRefused, StateUnreadable, SlowDown],
    }).middleware(ClaimBodyErrors),
    HttpApiEndpoint.delete("giveUp", "/world/claim", { success: MySite, error: [WorldMissing, ClaimRefused] }),
    HttpApiEndpoint.post("takeOutpost", "/world/outposts", {
      payload: OutpostBody,
      success: MyOutposts,
      error: [Invalid, WorldMissing, OutpostRefused, StateUnreadable, SlowDown],
    }).middleware(OutpostBodyErrors),
    HttpApiEndpoint.delete("giveUpOutpost", "/world/outposts/:site", {
      params: { site: Schema.String },
      success: MyOutposts,
      error: [WorldMissing, OutpostRefused, StateUnreadable],
    }),
    HttpApiEndpoint.get("yard", "/world/yard/:site", {
      params: { site: Schema.String },
      success: [WorldYard, YardUnchanged],
      error: [WorldMissing, StateUnreadable, SlowDown],
    }),
    HttpApiEndpoint.put("ride", "/world/ride", {
      payload: RideBody,
      success: RideKept,
      error: [Invalid, WorldMissing, SlowDown],
    }).middleware(RideBodyErrors),
    HttpApiEndpoint.get("rides", "/world/rides", { success: RidesShown, error: WorldMissing }),
    HttpApiEndpoint.post("gift", "/world/gift", { success: GiftTold, error: WorldMissing }),
    HttpApiEndpoint.post("refund", "/world/refund", { success: RefundTold, error: WorldMissing }),
    HttpApiEndpoint.get("carts", "/world/carts", { success: CartsShown, error: WorldMissing }),
    HttpApiEndpoint.get("towns", "/world/towns", { success: TownsShown, error: WorldMissing }),
    HttpApiEndpoint.post("post", "/world/post", {
      payload: PostBody,
      success: HttpApiSchema.WithHeaders(PostDone, PurseBeside),
      error: [Invalid, WorldMissing, PostRefused],
    }).middleware(PostBodyErrors),
    HttpApiEndpoint.get("roads", "/world/roads", { success: RoadsShown, error: WorldMissing }),
    HttpApiEndpoint.post("giveRoad", "/world/roads/:road", {
      params: { road: Schema.String },
      payload: RoadGiftBody,
      success: HttpApiSchema.WithHeaders(RoadAfterGift, PurseBeside),
      error: [Invalid, WorldMissing, RoadRefused],
    }).middleware(RoadGiftBodyErrors),
    HttpApiEndpoint.get("thanks", "/world/thanks", { success: [ThanksShown, ThanksUnchanged], error: WorldMissing }),
    HttpApiEndpoint.get("regions", "/world/regions", { success: WorldRegionsShown, error: WorldMissing }),
    HttpApiEndpoint.get("regionFile", "/world/regions/:region/world.json", {
      params: { region: Schema.String },
      success: [RegionText, RegionUnchanged],
      error: WorldMissing,
    }),
    HttpApiEndpoint.get("regionPicture", "/world/regions/:region/:picture", {
      params: { region: Schema.String, picture: Schema.Literals(["ground.png", "sites.png", "height.png"]) },
      success: [RegionPicture, RegionUnchanged],
      error: WorldMissing,
    }),
  )
  .middleware(Player)
  .prefix("/v1/game") {}

export class LeafApi extends HttpApi.make("sequoia-leaf")
  .add(SystemApi)
  .add(RatesApi)
  .add(MeApi)
  .add(GameHelloApi)
  .add(GameReportsApi)
  .add(GamePeopleApi)
  .add(GameLeafRoleApi)
  .add(GamePresenceApi)
  .add(GamePlayApi)
  .add(GameRaidApi)
  .add(GameSittingsApi)
  .add(GameCampsApi)
  .add(GameRequestsApi)
  .add(GameTallyApi)
  .add(GameAdminApi)
  .add(GameTuningApi)
  .add(GameTalkApi)
  .add(GameFeedbackApi)
  .add(GameItemsApi)
  .add(GameTradesApi)
  .add(GameWorldApi)
  .add(InternalApi)
  .middleware(BodyLimit)
  .middleware(Unexpected)
  .annotateMerge(OpenApi.annotations({ title: "Leaf", description: "The Sequoia guild currency and its game" })) {}

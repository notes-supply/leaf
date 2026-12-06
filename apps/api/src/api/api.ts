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
import type { DiscordId } from "../wire.ts";
import {
  CartBought,
  Coming,
  HomeChoices,
  HomeTaken,
  LandHome,
  OutpostChoices,
  OutpostGiven,
  RouteBody,
  RouteJoined,
  StillAnswer,
  StillsAnswer,
  TakeBody,
  TownClaims,
  townLandsEndpoint,
} from "./country.ts";
import {
  BadOrigin,
  BodyTooLarge,
  CountryMissing,
  GrantRefused,
  HomeRefused,
  IdentityUnavailable,
  InternalError,
  Invalid,
  MembersOnly,
  Missing,
  NotAMember,
  NotYou,
  OutpostRefused,
  PurchaseRefused,
  Refused,
  RequestRefused,
  RequestsUnavailable,
  RequestUnknown,
  RouteRefused,
  SlowDown,
  StaffOnly,
  StateUnreadable,
  Unauthorized,
} from "./errors.ts";
import {
  ActivityReport,
  Banners,
  CampLiked,
  Camps,
  CampVisitors,
  Events,
  GameMe,
  GrantBody,
  Granted,
  GuildEvents,
  Health,
  Hello,
  LeafRoleAnswer,
  Me,
  PageReportBody,
  Person,
  PlayBody,
  Played,
  PlayerLeaf,
  PlayShown,
  Png,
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
  RequestBody,
  RequestMade,
  Requests,
  RerollBody,
  Rerolled,
  Standings,
  Tally,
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

// Leaf's HTTP API, declared once: the server implements it, and its OpenAPI
// document (`/openapi.json`) is generated from it.

/** Who is making a request, as sequoia-backend vouches for them. */
export interface Identity {
  readonly playerId: PlayerId;
  /** The Minecraft account they signed in with, if they signed in with one. */
  readonly minecraft: MinecraftId | null;
  /** The Discord account they signed in with. */
  readonly discord: DiscordId | null;
  /** How they signed in: the website's session, or Leaf's own for Discord alone. */
  readonly via: "sequoia" | "discord";
  /** Whether the player has a Minecraft account now, however they signed in. */
  readonly linked: boolean;
  /** Whether they are to be asked to link a Wynncraft account: a member of the guild's Discord with none linked. */
  readonly askLink: boolean;
  readonly username: string;
  /** The player's rank in the guild, or null when they are not a member now. */
  readonly guildRank: string | null;
  readonly admin: boolean;
  /**
   * Who the backend's reward queue is asked as for them (`/v1/game/requests`): their website session,
   * or, with Leaf's own session, their linked Minecraft account; null when they have none.
   */
  readonly asker: Asker | null;
}

export class CurrentIdentity extends Context.Service<CurrentIdentity, Identity>()("leaf/api/CurrentIdentity") {}

/**
 * Whether someone is in the game as a guest: signed in, but neither a member of the guild now nor a
 * website admin. Guests play, and spend their Leaf on what is for everyone, but have no XP, quests
 * or news of the guild's.
 */
export const isGuest = (identity: Identity): boolean => identity.guildRank === null && !identity.admin;

/**
 * The cookie the Sequoia website signs members in with. It is set for the whole
 * `seqwawa.com` domain, so browsers send it to Leaf too.
 */
export const SessionCookie = HttpApiSecurity.apiKey({ key: "seq_session", in: "cookie" });

/**
 * Lets in current guild members with a Sequoia session, the token
 * sequoia-backend issued, sent as `Authorization: Bearer` or as the website's
 * session cookie. Provides who they are.
 */
export class Session extends HttpApiMiddleware.Service<Session, { provides: CurrentIdentity }>()("leaf/api/Session", {
  security: { bearer: HttpApiSecurity.bearer, cookie: SessionCookie },
  error: [Unauthorized, NotAMember, BadOrigin, IdentityUnavailable],
}) {}

/**
 * Lets in anyone with a Sequoia session, member of the guild or not, checked as `Session` checks
 * it but without its gate. The game's routes take it; whoever is neither a member nor an admin
 * plays as a guest (`isGuest`).
 */
export class Player extends HttpApiMiddleware.Service<Player, { provides: CurrentIdentity }>()("leaf/api/Player", {
  security: { bearer: HttpApiSecurity.bearer, cookie: SessionCookie },
  error: [Unauthorized, BadOrigin, IdentityUnavailable],
}) {}

/** Answers a failure nothing expected with `internal_error`, after logging it. */
export class Unexpected extends HttpApiMiddleware.Service<Unexpected>()("leaf/api/Unexpected", {
  error: InternalError,
}) {}

/** Reads a request's body only up to 16 KiB: a longer one gets 413 `body_too_large` unread. */
export class BodyLimit extends HttpApiMiddleware.Service<BodyLimit>()("leaf/api/BodyLimit", {
  error: BodyTooLarge,
}) {}

/**
 * Lets in sequoia-backend, by the internal token the two share (`BACKEND_INTERNAL_TOKEN`, the
 * backend's `APP_INTERNAL_API_TOKEN`), sent as `Authorization: Bearer`, and only over the server's
 * private network: a request that came through the public proxy is refused, token or not.
 */
export class Backend extends HttpApiMiddleware.Service<Backend>()("leaf/api/Backend", {
  security: { bearer: HttpApiSecurity.bearer },
  error: Unauthorized,
}) {}

/** Answers a purchase whose body is not `{ "player_id", "kind", "leaf" }` with `invalid_purchase`. */
export class PurchaseBodyErrors extends HttpApiMiddleware.Service<PurchaseBodyErrors>()("leaf/api/PurchaseBodyErrors", {
  error: Invalid,
}) {}

/** Answers a reroll whose body is not `{ "leaf": n }` with `invalid_cost`. */
export class RerollBodyErrors extends HttpApiMiddleware.Service<RerollBodyErrors>()("leaf/api/RerollBodyErrors", {
  error: Invalid,
}) {}

/** Answers a batch whose body is not `{ "commands": [...] }` with `invalid_command`. */
export class PlayBodyErrors extends HttpApiMiddleware.Service<PlayBodyErrors>()("leaf/api/PlayBodyErrors", {
  error: Invalid,
}) {}

/** Answers an opening of a sitting whose body is not `{ "player" }` with `invalid_command`. */
export class SittingBodyErrors extends HttpApiMiddleware.Service<SittingBodyErrors>()("leaf/api/SittingBodyErrors", {
  error: Invalid,
}) {}

/** Answers a guild request whose body is not an aspect, a tome or so many LE (`RequestBody`) with `invalid_request`. */
export class RequestBodyErrors extends HttpApiMiddleware.Service<RequestBodyErrors>()("leaf/api/RequestBodyErrors", {
  error: Invalid,
}) {}

/** Answers a home to take whose body is not `{ "site" }` with `invalid_site`. */
export class HomeBodyErrors extends HttpApiMiddleware.Service<HomeBodyErrors>()("leaf/api/HomeBodyErrors", {
  error: Invalid,
}) {}

/** Answers a staff grant whose body is not one (`GrantBody`) with `invalid_grant`. */
export class GrantBodyErrors extends HttpApiMiddleware.Service<GrantBodyErrors>()("leaf/api/GrantBodyErrors", {
  error: Invalid,
}) {}

/** Answers a page's report of its failure whose body is not one with `invalid_report`. */
export class PageErrorBodyErrors extends HttpApiMiddleware.Service<PageErrorBodyErrors>()(
  "leaf/api/PageErrorBodyErrors",
  {
    error: Invalid,
  },
) {}

/** Answers a presence whose body is not `{ "place" }` with one of the places with `invalid_place`. */
export class PresenceBodyErrors extends HttpApiMiddleware.Service<PresenceBodyErrors>()("leaf/api/PresenceBodyErrors", {
  error: Invalid,
}) {}

const EventPosition = { after: Schema.optional(Schema.String) };

const EventStream = Schema.String.pipe(HttpApiSchema.asText({ contentType: "text/event-stream" }));

export class SystemApi extends HttpApiGroup.make("system", { topLevel: true }).add(
  HttpApiEndpoint.get("healthz", "/healthz", { success: Health }),
) {}

/** What Leaf pays and costs, open to anyone: the website's guide to Leaf reads it. */
export class RatesApi extends HttpApiGroup.make("rates")
  .add(
    HttpApiEndpoint.get("rates", "/rates", {
      // The same until the next deploy: kept five minutes.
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

/** The one game route open to anyone: the game asks it to learn whether it is on a live server. */
export class GameHelloApi extends HttpApiGroup.make("gameHello")
  .add(HttpApiEndpoint.get("hello", "/hello", { success: Hello }))
  .prefix("/v1/game") {}

/**
 * Reports of errors and slow frames (`PAGE_ERRORS_PATH`), from Leaf's own pages, signed in or not.
 * A valid report is always answered 204, whether it was kept or let go of.
 */
export class GameReportsApi extends HttpApiGroup.make("gameReports")
  .add(
    HttpApiEndpoint.post("pageError", "/page-errors", {
      payload: PageReportBody,
      error: [Invalid, BadOrigin],
    }).middleware(PageErrorBodyErrors),
  )
  .prefix("/v1/game") {}

const GameParams = { game: Schema.String };

// What only the browser game uses, open to anyone signed in, members and guests alike, but for the
// guild's own news, in six groups. Their answers are recorded in `contracts/game/`, a file a group of routes.

/** The player as the game knows them, other people (faces, cards), the banners, and the guild's news. */
export class GamePeopleApi extends HttpApiGroup.make("gamePeople")
  .add(
    HttpApiEndpoint.get("me", "/me", { success: GameMe }),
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

/** The Leaf role in the guild's Discord: given (`PUT`) or taken away (`DELETE`), as the player says. */
export class GameLeafRoleApi extends HttpApiGroup.make("gameLeafRole")
  .add(
    HttpApiEndpoint.put("leafRoleOn", "/me/leaf-role", { success: LeafRoleAnswer, error: Refused }),
    HttpApiEndpoint.delete("leafRoleOff", "/me/leaf-role", { success: LeafRoleAnswer, error: Refused }),
  )
  .middleware(Player)
  .prefix("/v1/game") {}

/** Where in the game the player is, and who else is about. */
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

/** The games Leaf plays: a player's state and commands, a visit and a board. */
export class GamePlayApi extends HttpApiGroup.make("gamePlay")
  .add(
    HttpApiEndpoint.get("play", "/play/:game", {
      params: GameParams,
      // From a page that found its copy of the state not Leaf's: the tick it found it at.
      query: { differs: Schema.optional(Schema.String) },
      success: PlayShown,
      error: [Missing, StateUnreadable],
    }),
    HttpApiEndpoint.post("command", "/play/:game", {
      params: GameParams,
      payload: PlayBody,
      success: Played,
      error: [Invalid, Missing, NotYou, StateUnreadable, SlowDown],
    }).middleware(PlayBodyErrors),
    HttpApiEndpoint.get("standings", "/play/:game/standings", {
      params: GameParams,
      success: Standings,
      error: Missing,
    }),
    HttpApiEndpoint.get("visit", "/play/:game/of/:player", {
      params: { ...GameParams, player: Schema.String },
      success: PlayShown,
      error: [Missing, StateUnreadable, SlowDown],
    }),
  )
  .middleware(Player)
  .prefix("/v1/game") {}

/** Whose figures an endless board is of: everyone's (by default), or the members' own, a board apart. */
const RaidPool = { pool: Schema.optional(Schema.Literals(["fair", "own"])) };

/**
 * The Little Raid's endless runs: an endless way's board of the deepest rooms won, for all time or
 * this week, and the rooms of the Deep Woods the caller holds this week; each of everyone's figures
 * unless `pool` says the members' own.
 */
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

/**
 * The raid's sittings (its live tables): those open to sit at, opening one, one as the caller is
 * shown it (or unchanged since the `rev` the page has), commands at one, and the caller's record.
 */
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

/** The camps: every one there is, likes given and taken back, and the caller's own camp's visitors. */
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

/** The guild's requests a member may pay Leaf for. */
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

/** The Tally's boards. */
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

/**
 * The staff's routes: signed in as the game's routes are, but only for a session the guild's
 * backend marks as a website admin. Nothing here is sent to any other player.
 */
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

const KeyParams = { key: Schema.String };

/**
 * sequoia-backend's routes: a member's Leaf, and the guild requests (tomes, aspects, LE) it buys for
 * them with it, each by a key of the backend's. Not for browsers or the mod.
 */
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

const TownParams = { town: Schema.String };

/**
 * The country's homes (`docs/COUNTRY.md` 8): the sites of an open town the player may take, and
 * taking one. While the country is shut, every route is `404` (`country_shut`).
 */
export class GameCountryApi extends HttpApiGroup.make("gameCountry")
  .add(
    HttpApiEndpoint.get("homes", "/towns/:town/homes", {
      params: TownParams,
      success: [HomeChoices, Coming],
      error: [CountryMissing, HomeRefused, StateUnreadable],
    }),
    HttpApiEndpoint.post("takeHome", "/homes", {
      payload: TakeBody,
      success: [HomeTaken, Coming],
      error: [Invalid, CountryMissing, HomeRefused, StateUnreadable],
    }).middleware(HomeBodyErrors),
    HttpApiEndpoint.get("outposts", "/towns/:town/outposts", {
      params: TownParams,
      success: [OutpostChoices, Coming],
      error: [CountryMissing, OutpostRefused, StateUnreadable],
    }),
    HttpApiEndpoint.post("takeOutpost", "/outposts", {
      payload: TakeBody,
      success: [HomeTaken, Coming],
      error: [Invalid, CountryMissing, OutpostRefused, StateUnreadable],
    }).middleware(HomeBodyErrors),
    HttpApiEndpoint.post("joinRoute", "/routes", {
      payload: RouteBody,
      success: [RouteJoined, Coming],
      error: [Invalid, CountryMissing, RouteRefused, StateUnreadable],
    }).middleware(HomeBodyErrors),
    HttpApiEndpoint.post("buyCart", "/routes/:route/carts", {
      params: { route: Schema.String },
      success: CartBought,
      error: [CountryMissing, RouteRefused, StateUnreadable],
    }),
    HttpApiEndpoint.delete("giveUpOutpost", "/outposts/:site", {
      params: { site: Schema.String },
      success: OutpostGiven,
      error: [CountryMissing, OutpostRefused, StateUnreadable],
    }),
  )
  .middleware(Player)
  .prefix("/v1/game/country") {}

/** The claims of a town, for a map, where the yard on a land stands, and the stills of sites' yards: anybody may read them, signed in or not. */
export class CountryClaimsApi extends HttpApiGroup.make("countryClaims")
  .add(
    HttpApiEndpoint.get("claims", "/towns/:town/claims", {
      params: TownParams,
      success: TownClaims,
      error: CountryMissing,
    }),
    townLandsEndpoint,
    HttpApiEndpoint.get("landHome", "/lands/:land", {
      params: { land: Schema.String },
      success: LandHome,
      error: CountryMissing,
    }),
    HttpApiEndpoint.get("still", "/stills/:site", {
      params: { site: Schema.String },
      // `fresh=1`: made from the yard as Leaf keeps it now, never the one made in the last seconds (a watch just begun).
      query: { fresh: Schema.optional(Schema.String) },
      success: StillAnswer,
      error: CountryMissing,
    }),
    HttpApiEndpoint.get("stills", "/stills", {
      query: { sites: Schema.String, held: Schema.optional(Schema.String) },
      success: StillsAnswer,
      error: [Invalid, CountryMissing],
    }),
  )
  .prefix("/v1/game/country") {}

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
  .add(GameCountryApi)
  .add(CountryClaimsApi)
  .add(InternalApi)
  .middleware(BodyLimit)
  .middleware(Unexpected)
  .annotateMerge(OpenApi.annotations({ title: "Leaf", description: "The Sequoia guild currency and its game" })) {}

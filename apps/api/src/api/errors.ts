import { Schema } from "effect";

// Every error answer is `{ "code", "message" }`, with one class per kind of answer, each with its status.
// `code` is stable and machine-readable, and clients branch on it; the message
// is for people. `Schema.Error` encodes only these fields, so that is exactly
// what reaches the wire.

const answer = <const Codes extends readonly [string, ...string[]]>(...codes: Codes) => ({
  code: Schema.Literals(codes),
  message: Schema.String,
});

/** No session, or one the backend no longer accepts. */
export class Unauthorized extends Schema.Error<Unauthorized>("Unauthorized")(answer("unauthorized"), {
  httpApiStatus: 401,
}) {}

/** Signed in, but not a current Sequoia member. */
export class NotAMember extends Schema.Error<NotAMember>("NotAMember")(answer("not_a_member"), {
  httpApiStatus: 403,
}) {}

/** Something in the game only the guild's members may see or do, asked for by a guest. */
export class MembersOnly extends Schema.Error<MembersOnly>("MembersOnly")(answer("members_only"), {
  httpApiStatus: 403,
}) {}

/** The staff's view of who played, asked for by somebody who is not a website admin. */
export class StaffOnly extends Schema.Error<StaffOnly>("StaffOnly")(answer("staff_only"), {
  httpApiStatus: 403,
}) {}

/**
 * A batch of commands, or a visit, sent faster than a player may send them. Nothing was done: send
 * it again in a moment.
 */
export class SlowDown extends Schema.Error<SlowDown>("SlowDown")(answer("slow_down"), { httpApiStatus: 429 }) {}

/**
 * A write signed in with the session cookie that did not come from Leaf's own
 * pages. Another site can make a browser send the cookie, but not that `Origin`.
 */
export class BadOrigin extends Schema.Error<BadOrigin>("BadOrigin")(answer("bad_origin"), { httpApiStatus: 403 }) {}

/**
 * A request Leaf cannot read: an event id that is not one, a quest id that is
 * not one, a reroll without a cost, a player id that is not a UUID, a place in
 * town that is not one or a camp there that is not one, a number of days that is not one, a batch of commands
 * that is not one of the game's, a guild request that is not one or a tome
 * request without its reason, a purchase from sequoia-backend that is not
 * one, or has a key that is not one, or a home to take that names no site.
 */
export class Invalid extends Schema.Error<Invalid>("Invalid")(
  answer(
    "invalid_after",
    "invalid_quest",
    "invalid_cost",
    "invalid_uuid",
    "invalid_place",
    "invalid_camp",
    "invalid_days",
    "invalid_command",
    "invalid_request",
    "invalid_reason",
    "invalid_purchase",
    "invalid_key",
    "invalid_report",
    "invalid_grant",
    "invalid_site",
    "invalid_sites",
  ),
  { httpApiStatus: 400 },
) {}

/** A staff grant of a pull prize Leaf will not make, changing nothing: no release has the prize, or it is not open yet. */
export class GrantRefused extends Schema.Error<GrantRefused>("GrantRefused")(answer("no_such_prize", "not_released"), {
  httpApiStatus: 409,
}) {}

/**
 * Nothing there: a player with no skin Leaf can find, a game Leaf does not play, a game or a
 * player's state in it that cannot be visited, or a player Leaf does not know.
 */
export class Missing extends Schema.Error<Missing>("Missing")(
  answer("no_skin", "no_such_game", "nothing_to_visit", "no_such_player", "no_such_board"),
  { httpApiStatus: 404 },
) {}

/**
 * Commands from a page that believes it is another player than the session's,
 * such as one left open after someone else signed in. Nothing was done.
 */
export class NotYou extends Schema.Error<NotYou>("NotYou")(answer("not_you"), { httpApiStatus: 409 }) {}

/**
 * Commands from a page that plays on what the state stood on before a home was taken or moved
 * (`on`, Leaf's `playsOn`): their tiles are other ground now. Nothing of the batch was done; the
 * page reads the state again, and does none of what it was holding.
 */
export class Moved extends Schema.Error<Moved>("Moved")(answer("moved"), { httpApiStatus: 409 }) {}

/**
 * The player's state in a game, as Leaf stored it, does not read (a rules change that forgot an
 * older state, say). Nothing was done; it is kept as it is, and Leaf has logged whose it is.
 */
export class StateUnreadable extends Schema.Error<StateUnreadable>("StateUnreadable")(answer("state_unreadable"), {
  httpApiStatus: 409,
}) {}

/**
 * The country while it is shut (`COUNTRY_OPEN`), where every route of it is none; or a town or site
 * the country does not have, or a land no home stands on.
 */
export class CountryMissing extends Schema.Error<CountryMissing>("CountryMissing")(
  answer("country_shut", "no_such_town", "no_such_site", "no_such_claim", "no_such_yard"),
  { httpApiStatus: 404 },
) {}

/**
 * A home Leaf will not let the player take or move, keeping nothing: the site is somebody's (or
 * theirs already), it is not in a town open for homes, it does not hold the player's yard (the
 * message names the plot), they have a home already, it is a larger site offered only to a yard few
 * home sites hold; or, to move, their yard holds land of its site's own (naming a plot), or they
 * moved less than a day ago (saying from when they may); or the site's land could not be made (Leaf
 * says so in its log, and offers the site no more).
 */
export class HomeRefused extends Schema.Error<HomeRefused>("HomeRefused")(
  answer(
    "site_taken",
    "town_not_open",
    "does_not_hold",
    "has_home",
    "not_offered",
    "bought_land",
    "moved_lately",
    "no_road",
    "land_not_made",
  ),
  { httpApiStatus: 409 },
) {}

/** An outpost not taken or not given up (`docs/COUNTRY.md` 10), changing nothing; one whose land could not be made too. */
export class OutpostRefused extends Schema.Error<OutpostRefused>("OutpostRefused")(
  answer(
    "site_taken",
    "town_not_open",
    "no_home",
    "too_many",
    "not_yet",
    "price_moved",
    "not_enough_coins",
    "not_yours",
    "not_bare",
    "land_not_made",
  ),
  { httpApiStatus: 409 },
) {}

/** A route not joined, or a cart not bought (`docs/COUNTRY.md` 10), changing nothing. */
export class RouteRefused extends Schema.Error<RouteRefused>("RouteRefused")(
  answer("no_home", "same_yard", "no_such_yard", "no_way", "not_joined", "no_such_route", "not_bought"),
  { httpApiStatus: 409 },
) {}

/** A request body longer than Leaf reads, refused unread. */
export class BodyTooLarge extends Schema.Error<BodyTooLarge>("BodyTooLarge")(answer("body_too_large"), {
  httpApiStatus: 413,
}) {}

/**
 * A reroll Leaf refuses, a like of the player's own camp, or the Leaf role's switch for a session with
 * no Discord account, changing nothing.
 */
export class Refused extends Schema.Error<Refused>("Refused")(
  answer("not_current", "not_rerollable", "cost_changed", "insufficient_leaf", "own_camp", "no_discord"),
  { httpApiStatus: 409 },
) {}

/**
 * A purchase from sequoia-backend Leaf refuses, charging nothing: the player's balance does not
 * cover it, its key was used for another purchase, or its key was cancelled.
 */
export class PurchaseRefused extends Schema.Error<PurchaseRefused>("PurchaseRefused")(
  answer("insufficient_leaf", "key_in_use", "purchase_cancelled"),
  { httpApiStatus: 409 },
) {}

/** A guild request the backend would not make, and took nothing for, with its reason. */
export class RequestRefused extends Schema.Error<RequestRefused>("RequestRefused")(answer("request_refused"), {
  httpApiStatus: 409,
}) {}

/** The backend could not be asked about the guild's requests. */
export class RequestsUnavailable extends Schema.Error<RequestsUnavailable>("RequestsUnavailable")(
  answer("requests_unavailable"),
  { httpApiStatus: 503 },
) {}

/** A guild request sent to the backend with no answer that says whether it was made: it must not be sent again. */
export class RequestUnknown extends Schema.Error<RequestUnknown>("RequestUnknown")(answer("request_unknown"), {
  httpApiStatus: 504,
}) {}

/** Something nothing expected went wrong. It is logged with its cause. */
export class InternalError extends Schema.Error<InternalError>("InternalError")(answer("internal_error"), {
  httpApiStatus: 500,
}) {}

/** The backend could not be asked who the session belongs to. */
export class IdentityUnavailable extends Schema.Error<IdentityUnavailable>("IdentityUnavailable")(
  answer("identity_unavailable"),
  { httpApiStatus: 503 },
) {}

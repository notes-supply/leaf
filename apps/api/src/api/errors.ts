import { Schema } from "effect";

import { HOLDING_CODES, Party, TRADE_CODES } from "../trade/wire.ts";

const answer = <const Codes extends readonly [string, ...string[]]>(...codes: Codes) => ({
  code: Schema.Literals(codes),
  message: Schema.String,
});

export class Unauthorized extends Schema.Error<Unauthorized>("Unauthorized")(answer("unauthorized"), {
  httpApiStatus: 401,
}) {}

export class NotAMember extends Schema.Error<NotAMember>("NotAMember")(answer("not_a_member"), {
  httpApiStatus: 403,
}) {}

export class MembersOnly extends Schema.Error<MembersOnly>("MembersOnly")(answer("members_only"), {
  httpApiStatus: 403,
}) {}

export class StaffOnly extends Schema.Error<StaffOnly>("StaffOnly")(answer("staff_only"), {
  httpApiStatus: 403,
}) {}

export class SlowDown extends Schema.Error<SlowDown>("SlowDown")(answer("slow_down"), { httpApiStatus: 429 }) {}

/** A member's "Tell us what broke" over five this hour (`hour_full`) or twenty today (`day_full`). */
export class FeedbackFull extends Schema.Error<FeedbackFull>("FeedbackFull")(answer("hour_full", "day_full"), {
  httpApiStatus: 429,
}) {}

export class BadOrigin extends Schema.Error<BadOrigin>("BadOrigin")(answer("bad_origin"), { httpApiStatus: 403 }) {}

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
    "invalid_ride",
    "invalid_site",
    "invalid_sites",
    "invalid_tuning",
    "invalid_mute",
    "invalid_line",
    "invalid_item",
    "invalid_offer",
    "invalid_feedback",
    "invalid_outpost",
    "invalid_post",
    "invalid_company",
    "invalid_road_gift",
  ),
  { httpApiStatus: 400 },
) {}

export class GrantRefused extends Schema.Error<GrantRefused>("GrantRefused")(answer("no_such_prize", "not_released"), {
  httpApiStatus: 409,
}) {}

export class Missing extends Schema.Error<Missing>("Missing")(
  answer(
    "no_skin",
    "no_such_game",
    "nothing_to_visit",
    "no_such_player",
    "no_such_board",
    "no_such_tuning",
    "no_such_line",
    "no_such_item",
    "no_such_offer",
  ),
  { httpApiStatus: 404 },
) {}

export class NotYou extends Schema.Error<NotYou>("NotYou")(answer("not_you"), { httpApiStatus: 409 }) {}
// A batch played on a land the state no longer stands on (its home moved since the page read it): none of it is done.
export class Moved extends Schema.Error<Moved>("Moved")(answer("moved"), { httpApiStatus: 409 }) {}

export class StateUnreadable extends Schema.Error<StateUnreadable>("StateUnreadable")(answer("state_unreadable"), {
  httpApiStatus: 409,
}) {}

/** A Works yard asked for before it is made: while the world is open, a member's yard is made where they take their first home. */
export class NoYard extends Schema.Error<NoYard>("NoYard")(answer("no_yard"), { httpApiStatus: 409 }) {}

/** The world while it is shut (`WORLD_OPEN`), where every route of it is none; a site or region the world does not have; or a site nobody holds. */
export class WorldMissing extends Schema.Error<WorldMissing>("WorldMissing")(
  answer("world_shut", "no_such_site", "not_held", "no_such_region"),
  {
    httpApiStatus: 404,
  },
) {}

/** A home site not claimed, changing nothing: somebody holds it, or it is an outpost site, not offered yet. */
// `settled`: the claimant's yard holds a plot of its site's own land, so it neither moves nor gives its home up;
// `too_small`: the site cannot hold every plot the yard holds; `not_placed`: the rules would not set the yard there.
export class ClaimRefused extends Schema.Error<ClaimRefused>("ClaimRefused")(
  answer("taken", "gone", "outpost", "settled", "too_small", "no_room", "not_placed", "not_laid"),
  { httpApiStatus: 409 },
) {}

/**
 * An outpost not taken or not given up, changing nothing and paying nothing: `outposts_shut` while new takes are off;
 * `not_outpost` a home site; `taken` held by another; `gone` an account joined to another; `no_home` the caller's yard
 * not on its home's land yet; `too_many`, `not_yet`, `price_moved`, `not_enough_coins` the rules' (`outpostRefusal`);
 * `no_room`, `not_laid` its land not made (the second: try again); `not_yours` none of the caller's there; `not_bare`
 * something stands on it but its house; `routes` more routes between the caller's yards than the outposts left allow (the
 * message says how many to take up).
 */
export class OutpostRefused extends Schema.Error<OutpostRefused>("OutpostRefused")(
  answer(
    "outposts_shut",
    "not_outpost",
    "taken",
    "gone",
    "no_home",
    "too_many",
    "not_yet",
    "price_moved",
    "not_enough_coins",
    "no_room",
    "not_laid",
    "not_yours",
    "not_bare",
    "routes",
  ),
  { httpApiStatus: 409 },
) {}

/**
 * A gift to a road refused, changing nothing and taking nothing (`world/roads.ts`): `roads_shut` while gifts are off
 * (`WORLD_ROADS`); `no_such_road` no road of the world has that key; `finished` the road is as fast as a cart goes;
 * `bad_amount` not a whole number of Coins above none, or no id for the gift; `not_enough_coins` more than the purse holds.
 */
export class RoadRefused extends Schema.Error<RoadRefused>("RoadRefused")(
  answer("roads_shut", "no_such_road", "finished", "bad_amount", "not_enough_coins"),
  { httpApiStatus: 409 },
) {}

/**
 * A post run not started or not delivered, changing nothing and paying nothing (`world/post.ts`): `no_home` no Works home;
 * `no_such_town` a town the world has not, or a ride's box not 0; `not_next` not the member's next run from that square
 * (out of order, or ridden already); `all_done` past the square's last run; `wrong_town` not where the run is addressed;
 * `riding` a run already under way; `not_riding` no such run under way (delivered already, or never ridden); `early` its
 * ride not over on Leaf's clock; `wrong_box` not the box its seal names; `no_way` no road joins the two squares.
 */
export class PostRefused extends Schema.Error<PostRefused>("PostRefused")(
  answer(
    "no_home",
    "no_such_town",
    "not_next",
    "all_done",
    "wrong_town",
    "riding",
    "not_riding",
    "early",
    "wrong_box",
    "no_way",
  ),
  { httpApiStatus: 400 },
) {}

export class CompanyRefused extends Schema.Error<CompanyRefused>("CompanyRefused")(
  answer(
    "no_access",
    "no_home",
    "not_founder",
    "no_invite",
    "already_here",
    "not_here",
    "no_neighbour",
    "no_seat",
    "stale",
    "no_room",
    "shut",
    "no_door",
    "built",
    "repaired",
    "missing",
    "full",
    "outside",
    "occupied",
    "blocked",
    "fixed",
  ),
  { httpApiStatus: 409 },
) {}

export class BodyTooLarge extends Schema.Error<BodyTooLarge>("BodyTooLarge")(answer("body_too_large"), {
  httpApiStatus: 413,
}) {}

export class Refused extends Schema.Error<Refused>("Refused")(
  answer(
    "not_current",
    "not_rerollable",
    "cost_changed",
    "insufficient_leaf",
    "own_camp",
    "no_discord",
    "title_not_held",
  ),
  { httpApiStatus: 409 },
) {}

export class PurchaseRefused extends Schema.Error<PurchaseRefused>("PurchaseRefused")(
  answer("insufficient_leaf", "key_in_use", "purchase_cancelled"),
  { httpApiStatus: 409 },
) {}

/**
 * An item not bought or worn, changing nothing: Leaf is not spent in the game now, an item kept for good
 * is held already, the Leaf is short, `n` is not the next purchase, or the item is not held.
 */
export class ItemRefused extends Schema.Error<ItemRefused>("ItemRefused")(
  answer("leaf_closed", "already_held", "not_enough_leaf", "not_next", "not_held"),
  { httpApiStatus: 409 },
) {}

export class RequestRefused extends Schema.Error<RequestRefused>("RequestRefused")(answer("request_refused"), {
  httpApiStatus: 409,
}) {}

export class RequestsUnavailable extends Schema.Error<RequestsUnavailable>("RequestsUnavailable")(
  answer("requests_unavailable"),
  { httpApiStatus: 503 },
) {}

// A guild request sent to the backend with no answer that says whether it was made: it must not be sent again.
export class RequestUnknown extends Schema.Error<RequestUnknown>("RequestUnknown")(answer("request_unknown"), {
  httpApiStatus: 504,
}) {}

export class InternalError extends Schema.Error<InternalError>("InternalError")(answer("internal_error"), {
  httpApiStatus: 500,
}) {}

export class IdentityUnavailable extends Schema.Error<IdentityUnavailable>("IdentityUnavailable")(
  answer("identity_unavailable"),
  { httpApiStatus: 503 },
) {}

/**
 * A trade not made (`src/trade/`): `code` is one of a closed set, `message` its plain words to the caller. `by` is whose
 * holding or limit stopped it, the offer's maker or taker; `why` is what a void offer's side no longer held.
 */
export class TradeRefused extends Schema.Error<TradeRefused>("TradeRefused")(
  {
    ...answer(...TRADE_CODES),
    by: Schema.optional(Party),
    why: Schema.optional(Schema.Literals(HOLDING_CODES)),
  },
  { httpApiStatus: 409 },
) {}

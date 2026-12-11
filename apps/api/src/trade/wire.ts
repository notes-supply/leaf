import { COMMAND_ID } from "@sequoia-leaf/core";
import { NUMBERS } from "@sequoia-leaf/critters/numbers.ts";
import { TRADED_ITEMS, type TradeWhy } from "@sequoia-leaf/critters/trade.ts";
import { Schema } from "effect";

const Whole = (minimum: number, maximum = Number.MAX_SAFE_INTEGER) =>
  Schema.Int.check(Schema.isBetween({ minimum, maximum }));
export const Party = Schema.Literals(["maker", "taker"]);

/** One thing an offer names, as a page sends it: a critter by its holder's number, or a count of one item. */
export const ThingBody = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("critter"), n: Whole(1) }),
  Schema.Struct({ kind: Schema.Literal("item"), item: Schema.Literals(TRADED_ITEMS), count: Whole(1, NUMBERS.bag) }),
]);

/** An offer to another player (`with`, their Leaf id): `id` is the maker's own for it, so a retried make names the same offer. */
export const OfferBody = Schema.Struct({
  id: Schema.String.check(Schema.isPattern(COMMAND_ID)),
  with: Schema.String,
  gives: Schema.Array(ThingBody).check(Schema.isMaxLength(24)),
  takes: Schema.Array(ThingBody).check(Schema.isMaxLength(24)),
});

const Who = Schema.Struct({ id: Schema.String, name: Schema.String });
/** Who a critter is for good: who caught it, and their number for it then. */
const Caught = Schema.Struct({ by: Schema.String, n: Schema.Int });

/** A critter in an offer as it showed when the offer was made. Never its nickname: that is its owner's alone. */
export const CritterShown = Schema.Struct({
  species: Schema.String,
  form: Schema.String,
  level: Schema.Int,
  moonlit: Schema.Boolean,
  caught: Caught,
});

/** One thing an offer names, as it is kept and shown. */
export const ThingShown = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("critter"), n: Schema.Int, critter: CritterShown }),
  Schema.Struct({ kind: Schema.Literal("item"), item: Schema.Literals(TRADED_ITEMS), count: Schema.Int }),
]);

/** Why an offer cannot be made or is void, by the holdings it names (`TRADE_REFUSALS`). */
export const HOLDING_CODES = [
  "empty",
  "twice",
  "not_started",
  "no_such_critter",
  "walking",
  "last_critter",
  "not_enough",
  "hollow_full",
  "bag_full",
] as const satisfies readonly TradeWhy[];

/** Every way a trade is refused: the holdings' codes and the offer's own. */
export const TRADE_CODES = [
  ...HOLDING_CODES,
  "closed",
  "self",
  "too_many_things",
  "too_many_waiting",
  "daily_limit",
  "ended",
  "void",
  "catching_up",
] as const;

export const OFFER_STATUSES = ["waiting", "traded", "declined", "withdrawn", "void", "expired"] as const;

export const OfferShown = Schema.Struct({
  id: Schema.Int,
  maker: Who,
  taker: Who,
  gives: Schema.Array(ThingShown),
  takes: Schema.Array(ThingShown),
  made_at: Schema.String,
  until: Schema.String,
  status: Schema.Literals(OFFER_STATUSES),
  ended_at: Schema.NullOr(Schema.String),
  /** A void offer's why: the code of what one side no longer held, and whose it was. */
  void: Schema.NullOr(Schema.Struct({ code: Schema.Literals(HOLDING_CODES), by: Party })),
});

/** One thing a trade moved, `from` the maker or the taker: a critter with its giver's number (`was`) and its taker's (`now`). */
export const MovedShown = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("critter"),
    from: Party,
    species: Schema.String,
    moonlit: Schema.Boolean,
    xp: Schema.Int,
    caught: Caught,
    was: Schema.Int,
    now: Schema.Int,
  }),
  Schema.Struct({
    kind: Schema.Literal("item"),
    from: Party,
    item: Schema.Literals(TRADED_ITEMS),
    count: Schema.Int,
  }),
]);

export const TradeShown = Schema.Struct({
  offer: Schema.Int,
  at: Schema.String,
  maker: Who,
  taker: Who,
  moved: Schema.Array(MovedShown),
});

/**
 * What another player could trade now, for building an offer to them (`GET /v1/game/trades/with/{player}`): each
 * critter in their hollow and each item they hold one or more of, as an offer names them, and the numbers of those
 * critters out on a walk now. A critter on a walk is listed, but an offer naming it is refused `walking` until it is home.
 */
export const TradeableShown = Schema.Struct({
  player: Who,
  things: Schema.Array(ThingShown),
  walking: Schema.Array(Schema.Int),
});

export const TradesShown = Schema.Struct({
  open: Schema.Boolean,
  limits: Schema.Struct({ waiting: Schema.Int, things: Schema.Int, daily: Schema.Int, hours: Schema.Int }),
  /** Trades the caller finished today (UTC), of `limits.daily`. */
  today: Schema.Int,
  waiting_in: Schema.Array(OfferShown),
  waiting_out: Schema.Array(OfferShown),
  /** Offers to or from the caller that ended without a trade within the last `limits.hours`, newest first. */
  ended: Schema.Array(OfferShown),
  /** Trades the caller finished, newest first: the last 100. */
  trades: Schema.Array(TradeShown),
});

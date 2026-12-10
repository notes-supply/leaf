import { Schema } from "effect";

/**
 * How Critters trades run, as staff tune it (`PUT /v1/game/admin/tuning/trade`): whether trading is open at all;
 * the offers a player may have waiting, made and to answer, each way; the things a side of an offer may name (a
 * critter, or a count of one item); the trades a player may finish in a day (UTC); and the hours an offer waits
 * before it ends by itself.
 */
export interface TradeData {
  readonly open: boolean;
  readonly waiting: number;
  readonly things: number;
  readonly daily: number;
  readonly hours: number;
}

/** Shut until it is opened: nothing of trading shows to a player before then. */
export const TRADE_DEFAULT: TradeData = { open: false, waiting: 10, things: 6, daily: 10, hours: 48 };

const Count = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

export const TradeSchema: Schema.Codec<TradeData> = Schema.Struct({
  open: Schema.Boolean,
  waiting: Count(0, 100),
  things: Count(1, 24),
  daily: Count(0, 1000),
  hours: Count(1, 24 * 30),
});

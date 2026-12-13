/**
 * The Guild Works' road upgrades (`ROADS`): every member may give a road Coins, and goods by cart to the town it leads
 * to; a road's step is the most steps both have paid for, step `k` asking `stepCost(k)` Coins and goods worth as many at
 * the depot's price. Carts cross a road `fasterAt(step)` times as fast, everyone's: Leaf tells each yard its roads that
 * much shorter (`Towns.ways`, `Towns.between`), and the rules time a cart by the length told. A road is finished when a
 * cart crosses it in a tile's time, the least a told length counts (`mostSteps`): no step past that is asked.
 */
import { ROADS } from "./content/roads.ts";
import { arrivalOf } from "./orders.ts";
import { ALL_ITEMS, MILLI } from "./tables.ts";
import type { Counts } from "./yard.ts";

/** What step `k` of a road costs in Coins (from 1); its goods are worth as many Coins. */
export const stepCost = (k: number): number => Math.round(ROADS.first * ROADS.rise ** Math.max(0, k - 1));

/** How many times as fast carts cross a road at step `steps`. */
export const fasterAt = (steps: number): number => (1 + ROADS.faster) ** Math.max(0, steps);

/** The step at which a road of `length` tiles is finished: a cart crosses it in a tile's time, the least a road counts. */
export const mostSteps = (length: number): number =>
  Math.max(0, Math.ceil(Math.log(Math.max(1, length)) / Math.log(1 + ROADS.faster)));

/** The tier the depot's price of a road's goods is read at: its prices stop changing from there (`DEPOT_SCALE_TIER`). */
const PRICE_TIER = 10;

/** What goods given to a road are worth, in thousandths of a Coin at the depot's price. */
export function goodsWorth(given: Counts): number {
  let worth = 0;
  for (const k of ALL_ITEMS) worth += (given[k] ?? 0) * arrivalOf(k, PRICE_TIER);
  return worth;
}

/** A road's state from what has been given it: its step, how fast carts go on it, whether finished, and what the next step still asks. */
export interface RoadState {
  readonly step: number;
  readonly faster: number;
  readonly finished: boolean;
  /** What the next step still asks: Coins, and goods worth Coins at the depot's price (thousandths); none once finished. */
  readonly next: { readonly coins: number; readonly goods: number } | null;
}

/** A road of `length` tiles given `coins` Coins and goods worth `goods` thousandths of a Coin (`goodsWorth`). */
export function roadState(length: number, coins: number, goods: number): RoadState {
  const most = mostSteps(length);
  let [step, paid] = [0, 0];
  while (step < most) {
    const cost = stepCost(step + 1);
    if (coins < paid + cost || goods < (paid + cost) * MILLI) break;
    paid += cost;
    step++;
  }
  const finished = step >= most;
  const cost = stepCost(step + 1);
  return {
    step,
    faster: fasterAt(step),
    finished,
    next: finished
      ? null
      : { coins: Math.max(0, paid + cost - coins), goods: Math.max(0, (paid + cost) * MILLI - goods) },
  };
}

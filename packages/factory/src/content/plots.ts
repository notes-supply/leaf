/**
 * The guild land, plot by plot. Plots of sixteen tiles by twelve, in rings round the yard, make a map
 * as many plots wide and tall as the rings reach: nine by nine, with the yard in the middle. Each plot
 * is drawn here as rows of letters, one letter a tile, so the map can be read off the page and drawn
 * from the same data.
 *
 * Every plot is placed from the yard, which is at column 0 and row 0: a ring is the plots as many
 * plots away (the eight round the yard are the first). The map is as large as the plots it has, so
 * more land is more plots here; nothing kept moves, since a yard keeps its tiles measured from the
 * yard plot's corner (`codec.ts`). `landFrom` (`land.ts`) puts the rows into the form every land
 * has, in which a plot is a set of tiles and its number is its place in the land's list.
 *
 * The plots themselves are data, a module for each ring out from the yard (`rings/`): the first is
 * the yard and the eight round it; the second (16) and the third (24, in two modules by its south and
 * west sides and its north and east), put up for sale by tier 4's commission; and the fourth (32, in
 * two modules the same way), put up for sale by tier 6's. A ring of plots is added as a module of its
 * own there, its plots put on the end of `PLOTS`.
 *
 *   .  clear ground          d  deadfall        s  stone        o  ore
 *   c  clay                  a  sand            r  resin       v  salvage
 *   t  tar                   q  star crystal    k  coal (tier 9)
 *   ~  the stream            T  a redwood (nothing is built on one)        D  the depot
 *   =  a ford: the stream, with stepping stones across it that are walked over
 *
 * A letter of a thing the tables do not have yet is clear ground until they do (`land.ts`), to every
 * rule and on the page: nothing gathers it, nothing draws it, and no word or colour names it. Star
 * crystal's `q` lay so in the third ring from tier 5 until tier 7 gave it its thing (#300), and coal's
 * `k`, on six plots of the fourth ring, 120 tiles of its open ground (#431), until tier 9 gave coal
 * its thing: a deposit now, gathered as stone or ore is.
 */
import type { Wants } from "./items.ts";
import { FIRST } from "./rings/first.ts";
import { FOURTH_NORTH_EAST } from "./rings/fourth-north-east.ts";
import { FOURTH_SOUTH_WEST } from "./rings/fourth-south-west.ts";
import { SECOND } from "./rings/second.ts";
import { THIRD_NORTH_EAST } from "./rings/third-north-east.ts";
import { THIRD_SOUTH_WEST } from "./rings/third-south-west.ts";

/**
 * Coins to fell a redwood that stands on a plot the yard owns, once felling is studied: the first
 * costs `first`, and each of the first `risesFor` half as much again as the one before, rounded down to a whole
 * `round`; every one after costs what the last of those did (`fellPrice`; 13-12, the lead: the rise had become a wall,
 * as land's had). Its tiles are then ground like any other.
 */
export const FELLING = { first: 1000, round: 100, risesFor: 10 } as const;

/**
 * What the `k`th redwood a yard fells costs (from 1): the first `FELLING.first`, each after half as much again,
 * rounded down to a whole `FELLING.round`, up to the `FELLING.risesFor`th; every one after costs what that one did.
 */
export function fellPriceAt(k: number): number {
  let p: number = FELLING.first;
  const rises = Math.min(Math.max(0, k - 1), FELLING.risesFor - 1);
  for (let n = 0; n < rises; n++) p = Math.floor((p + Math.floor(p / 2)) / FELLING.round) * FELLING.round;
  return p;
}

/** What every redwood after the first `FELLING.risesFor` costs to fell. */
export const FELL_FLAT = fellPriceAt(FELLING.risesFor);

export const PLOT_W = 16;
export const PLOT_H = 12;

/**
 * Land past the first ring is dear, and dearer with what is owned of it: every `worth` Coins of base
 * price of the plots of ring `from` or further a yard owns make the land of those rings it has yet to
 * buy `percent` per cent dearer, a part of `worth` a part of that, so any order of buying comes to the
 * same (`plotPrice`, in `land.ts`). Plots nearer keep their own price and count for nothing. After
 * `steps` of them (`steps` times `worth` owned: 2.152 times the base) it rises no more, and every plot
 * after pays that (13-12, the lead: the rise had become a wall, not a price).
 */
export const RISE = { from: 2, percent: 8, worth: 500_000, steps: 10 } as const;

/** How many tiles a plot of the guild land has. */
export const PLOT_TILES = PLOT_W * PLOT_H;

export interface PlotInfo {
  /** What it is called where a yard is kept and on the wire: unique on the land. */
  readonly id: string;
  readonly name: string;
  /** Where it sits, in plots from the yard: column (east) and row (south), below 0 west and north. */
  readonly col: number;
  readonly row: number;
  /**
   * The step of the land that puts it up for sale (`Unlocks.land`): goals open a step, and a plot is
   * for sale once its step is open. 0 the yard plot, 1 Long Meadow, 2 the Clay Bank, Stream Bend and
   * the Old Quarry, 3 Resin Grove, 4 Windfall Hollow, the Far Seam and the Millpond, 5 the second and
   * third rings (tier 4's commission), 6 the fourth ring (tier 6's).
   */
  readonly step: number;
  /** Coins to open it: its base price, from which a plot that rises rises (`RISE`). The yard itself is free. */
  readonly price: number;
  /**
   * Goods delivered to the depot to clear it before it is bought (`clearing.ts`): every plot past the
   * first ring has one, of 2 or 3 goods the yard already makes, sized in line-hours by its ring.
   */
  readonly clearing?: Wants;
  /** Why anyone would want it. */
  readonly why: string;
  readonly rows: readonly string[];
}

/** Every plot, ring by ring out from the yard. */
export const PLOTS: readonly PlotInfo[] = [
  ...FIRST,
  ...SECOND,
  ...THIRD_SOUTH_WEST,
  ...THIRD_NORTH_EAST,
  ...FOURTH_SOUTH_WEST,
  ...FOURTH_NORTH_EAST,
];

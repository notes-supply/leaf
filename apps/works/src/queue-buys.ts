/**
 * The plots a yard's queue cleared while its owner was away (`queueCleared`, the rules' `clearing.ts`),
 * bought by the page once they are on it, with the member's own `buyPlot` at the price as it stands:
 * handing a clearing over costs nothing, so the rules' ticks spend no Coins, and what the member lined
 * up to clear is bought only with them there. Never in a visit, nor while the letter about a time away
 * waits to be read. One plot at a time, `BUYS.gap` seconds apart, each only with the Coins for it in
 * the purse, so the undergrowth of each comes down before their eyes as a plot bought by hand does.
 *
 * Each plot is tried once a page load. One that was not bought after all (Leaf refused it, its copy
 * having run ahead of Leaf's) is tried again only once the page has read Leaf's yard since, and at
 * most `BUYS.tries` times in all: a refusal can never loop. What was bought this page load is kept
 * (`boughtByQueue`), for Orders to say.
 */
import { type Plot, plotPrice, readyToBuy, type Yard } from "@sequoia-leaf/factory";

import { mayTry, type Tried, triedAgain } from "./auto.ts";
import { S } from "./state.ts";
import { coins, takesAutomaticCommands, yardReads } from "./yard.ts";

/** How the page buys the queue's plots: seconds of the screen's clock between two, and the most times one plot is tried a page load. */
export const BUYS = { gap: 1, tries: 3 } as const;

/** A plot the page bought for the queue this page load, and for how much. */
export interface Bought {
  readonly site: number | null;
  readonly plot: Plot;
  readonly name: string;
  readonly price: number;
}

const kept = { tried: new Map<string, Tried>(), at: -Infinity, bought: [] as Bought[] };

/** What a plot is tried by: its yard (home, or an outpost by its site) and itself, since each yard numbers its own plots. */
export const triedKey = (w: Yard, p: Plot): string => `${w.site ?? "home"}:${p}`;

/** The plot to buy now, of those the queue cleared, in their order: the first that can be bought with the Coins there are and may be tried. */
export function dueToBuy(w: Yard, purse: number, reads: number, tried: ReadonlyMap<string, Tried>): Plot | null {
  return (
    w.queueCleared.find(
      (p) => readyToBuy(w, p) && purse >= plotPrice(w, p) && mayTry(tried.get(triedKey(w, p)), reads, BUYS.tries),
    ) ?? null
  );
}

/**
 * Buys the first plot due by `buy` (the page's own buying, at the price as it stands), at most one each
 * `BUYS.gap` seconds. `letter`: the letter about a time away is up. Gives the plot, or null.
 */
export function buyDue(letter: boolean, buy: (plot: Plot, price: number) => boolean): Plot | null {
  const w = S.world;
  if (w.queueCleared.length === 0 || S.t < kept.at + BUYS.gap) return null;
  if (S.visiting !== null || letter || w.away !== null || !takesAutomaticCommands()) return null;
  const reads = yardReads();
  const plot = dueToBuy(w, coins(), reads, kept.tried);
  if (plot === null) return null;
  kept.tried.set(triedKey(w, plot), triedAgain(kept.tried.get(triedKey(w, plot)), reads));
  kept.at = S.t;
  const price = plotPrice(w, plot);
  if (buy(plot, price)) kept.bought.push({ site: w.site, plot, name: w.land.plots[plot]?.name ?? "", price });
  return plot;
}

/** What the page has bought for the queue this page load, in the order it bought them. */
export const boughtByQueue = (): readonly Bought[] => kept.bought;

/** Forgets what was tried and bought (for tests: each is a page load of its own). */
export function forgetBuys(): void {
  kept.tried.clear();
  kept.bought.length = 0;
  kept.at = -Infinity;
}

/**
 * Rings, prices and clearings of natural plots. A natural plot's ring is one more than the stamp's last, and one more for
 * each plot between it and the stamp. A ring's natural plots, the nearest the depot first, take the guild ring's price
 * curve by area: its guild plots in price order laid end to end as a line of tiles, each natural plot the next stretch
 * as long as its own tiles, at their Coins a tile, rounded up to two figures (`pricesOf`); past the line, its dearest;
 * past the guild land's last ring, its last ring's dearest. Each takes the step and clearing of the guild plot its
 * stretch starts on. No plot's clearing asks for a good made of the salvage or star crystal that lies in it (the scarce
 * things it is bought for): such a plot takes the clearing of the ring's plot nearest in price whose goods are not.
 */
import {
  type Item,
  item,
  itemNamed,
  LAND,
  MIXES_N,
  PLOT_TILES,
  PLOTS,
  RECIPE,
  type Wants,
} from "@sequoia-leaf/factory";

import { type DepositName, DEPOSITS, noDeposits, Refusal } from "./rule.ts";

/** A guild plot's price, step and clearing. */
export interface Priced {
  readonly price: number;
  readonly step: number;
  readonly clearing: Wants;
}

/** A guild plot of a ring as natural plots are priced from it: its id too. */
interface Guild extends Priced {
  readonly id: string;
}

/** The guild land's last ring. */
export const LAST_RING = Math.max(...LAND.plots.map((p) => p.ring));

/**
 * The guild land's plots of each ring, the cheapest first (of two alike, the first listed). The first ring's too: since
 * 12-09 a yard keeps only the homestead plots it holds, and the rest of the homestead are natural plots of the first ring.
 */
const BY_PRICE: ReadonlyMap<number, readonly Guild[]> = new Map(
  Array.from({ length: LAST_RING }, (_, k) => {
    const ring = k + 1;
    const plots = PLOTS.filter((info, n) => info.id === LAND.plots[n]?.id && LAND.plots[n]?.ring === ring).toSorted(
      (a, b) => a.price - b.price,
    );
    return [ring, plots.map(({ id, price, step, clearing }) => ({ id, price, step, clearing: clearing ?? {} }))];
  }),
);

/** The scarce things a plot is bought for: none of its clearing's goods may be made of those that lie in it. */
const SCARCE: readonly DepositName[] = ["salvage", "crystal"];

/** What lies in the ground that a good is made of, all the way down: through each recipe, and what a mix breaks or distils it from. */
export function groundIn(good: Item): Set<Item> {
  const [found, seen, todo] = [new Set<Item>(), new Set<Item>([good]), [good]];
  for (let n = todo.pop(); n !== undefined; n = todo.pop()) {
    const [recipe, mix] = [RECIPE[n], MIXES_N.find((m) => m.gives.includes(n))];
    const from: readonly Item[] = recipe ? recipe.from : mix ? [mix.from] : [];
    if (from.length === 0) found.add(n);
    for (const part of from.filter((f) => !seen.has(f))) {
      seen.add(part);
      todo.push(part);
    }
  }
  return found;
}

/** Whether a clearing asks for a good made of one of the scarce things a plot holds. */
export function asksFor(clearing: Wants, holds: ReadonlySet<DepositName>): boolean {
  const scarce = new Set(SCARCE.filter((d) => holds.has(d)).map(item));
  return Object.keys(clearing).some((name) => {
    const good = itemNamed(name);
    return good !== null && [...groundIn(good)].some((n) => scarce.has(n));
  });
}

/**
 * A natural plot as it is priced: its ring, its tiles, how far its middle lies from the depot, what lies in it, and the
 * guild plot whose role it takes, if any (a new yard's, `first.ts`).
 */
export interface ToPrice {
  readonly ring: number;
  readonly tiles: number;
  readonly far: number;
  readonly holds: ReadonlySet<DepositName>;
  readonly as?: string | undefined;
}

/** A number as a player would call round: to two figures, the nearest (7,291 is 7,300; 1,250 is 1,300). */
export function roundly(v: number): number {
  if (v <= 0) return 0;
  const step = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 1);
  return Math.round(v / step) * step;
}

/** A count of a home's clearing `times` over, as a player would call it: a home's (1) as it is. */
const timesOf = (count: number, times: number): number => (times === 1 ? count : roundly(count * times));

/** A guild plot's number for 192 tiles, for a plot of `tiles`: as many times as its tiles are 192, round, never under the guild plot's own. */
const byArea = (v: number, tiles: number): number => Math.max(v, roundly((v * tiles) / PLOT_TILES));

/** A number rounded up to two figures, as a price is: 625 is 630, 3,851 is 3,900. */
export function upTwo(v: number): number {
  if (v <= 0) return 0;
  const step = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 1);
  return Math.ceil(Math.round(v * 1000) / 1000 / step) * step;
}

/**
 * Coins for a stretch of a ring's guild plots laid end to end in price order (`line`), as a line of tiles: from tile
 * `from`, `tiles` long, each tile at its guild plot's Coins a tile, and past the line's end at its dearest's.
 */
export function curveCost(line: readonly { readonly price: number }[], from: number, tiles: number): number {
  let cost = 0;
  for (let t = from; t < from + tiles;) {
    const k = Math.floor(t / PLOT_TILES);
    const own = line[Math.min(k, line.length - 1)];
    const run = k < line.length ? Math.min(from + tiles, (k + 1) * PLOT_TILES) - t : from + tiles - t;
    cost += ((own?.price ?? 0) * run) / PLOT_TILES;
    t += run;
  }
  return cost;
}

/** The guild plots of a ring a land's natural plots stand for, cheapest first: those it does not lay (`laid`: stamped, or taken by a role); past the guild's last ring, its last's dearest. */
export function lineOf(ring: number, laid: ReadonlySet<string>): readonly Guild[] {
  const all = BY_PRICE.get(Math.min(ring, LAST_RING)) ?? [];
  if (ring > LAST_RING) return all.slice(-1);
  const left = all.filter((g) => !laid.has(g.id));
  return left.length > 0 ? left : all.slice(-1);
}

/**
 * Each natural plot's base price, step and clearing (`ToPrice`, in the plots' order). A ring's natural plots, the nearest
 * the depot first, take the ring's guild price curve by area (`lineOf`, `curveCost`): each the next stretch of its
 * guild plots in price order as long as its own tiles, at their Coins a tile, rounded up to two figures; so early plots
 * are cheap and late ones dear whatever their sizes, and a ring's natural land costs what as many guild tiles do. Its
 * step and clearing are those of the guild plot its stretch starts on, each good of the clearing as many times as its
 * tiles are 192 and `clearing` times a home's (`SiteRule.clearing`). A plot that takes a guild plot's role (`as`) is
 * priced as it, and that plot is out of the line.
 */
export function pricesOf(plots: readonly ToPrice[], clearing = 1, laid: ReadonlySet<string> = new Set()): Priced[] {
  const out: Priced[] = [];
  const times = (asks: Wants, tiles: number): Wants =>
    Object.fromEntries(
      Object.entries(asks).map(([good, count]) => [good, timesOf(byArea(count ?? 0, tiles), clearing)]),
    );
  for (const ring of new Set(plots.map((p) => p.ring))) {
    const all = BY_PRICE.get(Math.min(ring, LAST_RING)) ?? [];
    const roles = plots.flatMap((p) => (p.ring === ring && p.as !== undefined ? [p.as] : []));
    const line = lineOf(ring, new Set([...laid, ...roles]));
    const ours = plots.flatMap((p, n) => (p.ring === ring && p.as === undefined ? [n] : []));
    ours.sort((a, b) => (plots[a]?.far ?? 0) - (plots[b]?.far ?? 0) || a - b);
    let from = 0;
    for (const n of ours) {
      const plot = plots[n];
      if (plot === undefined) continue;
      const at = Math.min(Math.floor(from / PLOT_TILES), line.length - 1);
      const own = line[at];
      if (own === undefined) throw new Error(`The guild land has no plot of ring ${ring}.`);
      const price = upTwo(curveCost(line, from, plot.tiles));
      out[n] = { price, step: own.step, clearing: times(clearingFor(line, at, plot.holds), plot.tiles) };
      from += plot.tiles;
    }
    plots.forEach((plot, n) => {
      const own = all.find((g) => plot.ring === ring && g.id === plot.as);
      if (own !== undefined) out[n] = { price: own.price, step: own.step, clearing: times(own.clearing, PLOT_TILES) };
    });
  }
  return out;
}

/**
 * The clearing of a ring's plot at `at` (by price); or where that asks for a good made of what the
 * plot holds, the clearing of the ring's plot nearest it in price that does not (of two as near, the
 * cheaper, then the first listed).
 */
export function clearingFor(table: readonly Priced[], at: number, holds: ReadonlySet<DepositName>): Wants {
  const own = table[at];
  if (own !== undefined && !asksFor(own.clearing, holds)) return own.clearing;
  const price = own?.price ?? 0;
  let nearest: Priced | null = null;
  for (const p of table) {
    if (asksFor(p.clearing, holds)) continue;
    const [a, b] = [Math.abs(p.price - price), nearest === null ? Infinity : Math.abs(nearest.price - price)];
    if (a < b || (a === b && p.price < (nearest?.price ?? Infinity))) nearest = p;
  }
  if (nearest === null) throw new Refusal("This site's land has a plot no clearing can be asked for.");
  return nearest.clearing;
}

/** The guild land's plots of a ring past the first, the cheapest first: each one's price, step and clearing. */
export const ringTable = (ring: number): readonly Priced[] => BY_PRICE.get(Math.min(ring, LAST_RING)) ?? [];

/** What the plots of a ring of the guild land hold of each thing, and how many tiles they have. */
export interface RingHolds {
  readonly tiles: number;
  readonly holds: Readonly<Record<DepositName, number>>;
}

/** The guild land's rings, by number, from the yard's. */
export const GUILD_RINGS: readonly RingHolds[] = Array.from({ length: LAST_RING + 1 }, (_, ring) => {
  const holds = noDeposits();
  let tiles = 0;
  for (let i = 0; i < LAND.w * LAND.h; i++) {
    const p = LAND.plots[LAND.plot[i] ?? -1];
    if (p?.ring !== ring) continue;
    tiles++;
    const d = DEPOSITS.find((name) => item(name) === LAND.deposit[i]);
    if (d !== undefined) holds[d]++;
  }
  return { tiles, holds };
});

/** Where a thing first lies on the guild land: the first ring that holds it, and the cheapest plot that holds it, by its step and how many tiles of the thing it holds. */
export interface First {
  readonly ring: number;
  readonly step: number;
  readonly tiles: number;
}

/** How many tiles of each thing each guild plot holds, by its number. */
const GUILD_COUNTS: readonly Record<DepositName, number>[] = (() => {
  const counts = LAND.plots.map(() => noDeposits());
  LAND.deposit.forEach((n, i) => {
    const d = DEPOSITS.find((name) => item(name) === n);
    const row = counts[LAND.plot[i] ?? -1];
    if (d !== undefined && row !== undefined) row[d]++;
  });
  return counts;
})();

/** Where a thing first lies on the guild land (`First`). */
function firstOf(d: DepositName): First {
  const holding = LAND.plots.filter((p) => (GUILD_COUNTS[p.plot]?.[d] ?? 0) > 0);
  const cheapest = holding.reduce((a, b) => (b.price < a.price ? b : a));
  return {
    ring: Math.min(...holding.map((p) => p.ring)),
    step: cheapest.step,
    tiles: GUILD_COUNTS[cheapest.plot]?.[d] ?? 0,
  };
}

/**
 * Where each thing first lies on the guild land, worked out from its plots (`First`). A home holds
 * each no further out, opened no later and no less: nothing a tier
 * needs comes later, or dearer, in a home than on the guild land.
 */
export const FIRSTS: Readonly<Record<DepositName, First>> = {
  deadfall: firstOf("deadfall"),
  stone: firstOf("stone"),
  ore: firstOf("ore"),
  clay: firstOf("clay"),
  sand: firstOf("sand"),
  resin: firstOf("resin"),
  salvage: firstOf("salvage"),
  tar: firstOf("tar"),
  crystal: firstOf("crystal"),
  coal: firstOf("coal"),
};

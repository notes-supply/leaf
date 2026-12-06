/**
 * Rings, prices and clearings of natural plots (`docs/COUNTRY.md`, section 6, steps 4 and 6). A
 * natural plot's ring is one more than the stamp's last, and one more for each plot between it and
 * the stamp. The natural plots of a ring, the nearest the depot first, take the base prices and
 * clearings of the guild land's plots of that ring, the cheapest first, the dearest again where the
 * ring has more; a ring past the guild land's last takes its last ring's dearest. A plot takes the
 * step its ring opens at on the guild land. No plot's clearing asks for a good made of the salvage or
 * star crystal that lies in it (the scarce things it is bought for): such a plot takes the clearing
 * of the ring's plot nearest in price whose goods are not.
 */
import { type Item, item, itemNamed, LAND, MIXES_N, PLOTS, RECIPE, type Wants } from "@sequoia-leaf/factory";

import { type DepositName, DEPOSITS, noDeposits } from "./rule.ts";

/** A guild plot's price, step and clearing. */
interface Priced {
  readonly price: number;
  readonly step: number;
  readonly clearing: Wants;
}

/** The guild land's last ring. */
export const LAST_RING = Math.max(...LAND.plots.map((p) => p.ring));

/** The guild land's plots of each ring past the first, the cheapest first (of two alike, the first listed). */
const BY_PRICE: ReadonlyMap<number, readonly Priced[]> = new Map(
  Array.from({ length: LAST_RING - 1 }, (_, k) => {
    const ring = k + 2;
    const plots = PLOTS.filter((info, n) => info.id === LAND.plots[n]?.id && LAND.plots[n]?.ring === ring).toSorted(
      (a, b) => a.price - b.price,
    );
    return [ring, plots.map(({ price, step, clearing }) => ({ price, step, clearing: clearing ?? {} }))];
  }),
);

/** The scarce things a plot is bought for: none of its clearing's goods may be made of those that lie in it. */
const SCARCE: readonly DepositName[] = ["salvage", "crystal"];

/** What lies in the ground that a good is made of, all the way down: through each recipe, and what a mix breaks or distils it from. */
function groundIn(good: Item): Set<Item> {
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

/** A natural plot as it is priced: its ring, how far its middle lies from the depot, and what lies in it. */
export interface ToPrice {
  readonly ring: number;
  readonly far: number;
  readonly holds: ReadonlySet<DepositName>;
}

/**
 * Each natural plot's base price, step and clearing (`ToPrice`, in the plots' order): by its ring and
 * its place in it, the nearest the depot first.
 */
export function pricesOf(plots: readonly ToPrice[]): Priced[] {
  const out: Priced[] = [];
  const rings = new Set(plots.map((p) => p.ring));
  for (const ring of rings) {
    const table = BY_PRICE.get(Math.min(ring, LAST_RING)) ?? [];
    const ours = plots.flatMap((p, n) => (p.ring === ring ? [n] : []));
    ours.sort((a, b) => (plots[a]?.far ?? 0) - (plots[b]?.far ?? 0) || a - b);
    ours.forEach((n, place) => {
      const at = ring > LAST_RING ? table.length - 1 : Math.min(place, table.length - 1);
      const own = table[at];
      if (own === undefined) throw new Error(`The guild land has no plot of ring ${ring}.`);
      out[n] = { price: own.price, step: own.step, clearing: clearingFor(table, at, plots[n]?.holds ?? new Set()) };
    });
  }
  return out;
}

/** The clearing of a ring's plot at `at` (by price), or where it asks for a good made of what the plot holds, the nearest in price that does not. */
function clearingFor(table: readonly Priced[], at: number, holds: ReadonlySet<DepositName>): Wants {
  for (let d = 0; d < table.length * 2; d++) {
    const k = at + (d % 2 === 0 ? d / 2 : -(d + 1) / 2);
    const clearing = table[k]?.clearing;
    if (clearing !== undefined && !asksFor(clearing, holds)) return clearing;
  }
  throw new Error("Every clearing of the ring asks for what the plot holds.");
}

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

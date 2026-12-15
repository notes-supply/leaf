import { TOWN_ORDERS } from "./content/towns.ts";
import { ASK, GOALS, RESEARCH_WORTH } from "./tables.ts";
import { counts, type Yard } from "./yard.ts";

/** Match one per cent of the tier's research cost for a whole cart. Same tenths of worth as a Study. */
const helpByTier: number[] = [];
for (const [g, goal] of GOALS.entries()) {
  helpByTier[goal.tier] = (helpByTier[goal.tier] ?? 0) + (ASK[g] ?? 0);
}

export const helpFor = (tier: number): number =>
  Math.floor(((helpByTier[Math.max(TOWN_ORDERS.studyTier, tier)] ?? 0) * TOWN_ORDERS.researchPercent) / 100);

export const helpLeft = (y: Yard): number => y.townHelp.earned - y.townHelp.used;

/**
 * Match only goods actually delivered. With 7 still needed, 4 real goods finish the job
 * and use 3 matches. A remainder too small for a whole good waits for something cheaper.
 * The decoder restores help after restoring progress, so a save cannot match the same good twice.
 */
export function matched(y: Yard, k: number, offered: number, needed: number): number {
  const each = RESEARCH_WORTH[k] ?? 0;
  if (offered <= 0 || each <= 0 || needed < 2 || !y.townHelp.earned) return 0;
  const extra = Math.min(offered, Math.floor(needed / 2), Math.floor(helpLeft(y) / each));
  y.townHelp.used += extra * each;
  return extra;
}

/** One cumulative postcard per member and order, whether a good comes by cart or from the depot. */
export function supply(home: Yard, town: number, k: number, n: number): number {
  const order = home.towns.orders[town];
  if (!order?.want[k]) return 0;
  let gift = home.gifts.find((g) => g.town === town && g.n === order.n);
  if (!gift) {
    gift = { town, n: order.n, gave: counts(), total: 0 };
    home.gifts = [...home.gifts.filter((g) => g.town !== town || g.n >= order.n - 1), gift];
  }
  gift.total ??= gift.gave.reduce((a, b) => a + b, 0);
  const given = gift.gave[k] ?? 0;
  const left = order.limit === undefined ? (order.cap[k] ?? 0) - given : order.limit - gift.total;
  const took = Math.min(n, Math.max(0, left));
  gift.gave[k] = given + took;
  gift.total += took;
  return took;
}

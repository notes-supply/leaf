import * as F from "@sequoia-leaf/factory";

/** Counts by name as stored, read. */
export const countsOf = (text: string): F.Counts => {
  try {
    return F.untally(JSON.parse(text), 1e9);
  } catch {
    return new Float64Array(F.ITEM_COUNT);
  }
};

/** Each counted good earns 1 Coin. A postcard is cumulative, so neither the cap nor a stale
 * copy can take back a good or make it payable twice. The bonus still uses the same count. */
export function cartReceipt(
  want: F.Counts,
  cap: F.Counts,
  gave: F.Counts,
  previous: { given: string; counted: number; cartPay: number } | undefined,
) {
  if (previous) {
    const before = countsOf(previous.given);
    for (const k of F.ALL_ITEMS) gave[k] = Math.max(gave[k] ?? 0, before[k] ?? 0);
  }
  const counted = Math.max(previous?.counted ?? 0, F.countedOf(want, cap, gave));
  return { given: JSON.stringify(F.tally(gave)), counted, coins: counted - (previous?.cartPay ?? 0) };
}

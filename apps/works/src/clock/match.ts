/**
 * Match: the clock at which a piece would have had no waiting to do. A piece that waits for parts
 * takes less than its clock asks, and one whose output has nowhere to go makes less; either way what
 * it did is its clock times the share of its ticks it worked, and that is the lower of what arrived
 * and what was taken. So the match is its clock times that share, an exact fraction of its own pace.
 *
 * The share is counted over how the piece stood each tick of the last minute (`Stood`, kept by
 * whoever mounts the section, `ui/clocks.ts`: the rules count no flow by piece), over whole turns of
 * work and waiting: from the first tick it took up work again to the last. A machine fed every 15
 * ticks that works 12 of them is then 12 of 15 whatever tick the count began on, where a minute cut
 * anywhere would be a tick or two out. A turn longer than the count has no two such ticks, and is
 * counted over the whole minute once a whole minute is counted.
 *
 * Match never raises a clock: a piece that never waits takes all it asks for, and how much more would
 * arrive, or be taken, cannot be told from the piece.
 */
import { CLOCK_LEAST } from "@sequoia-leaf/factory";

import { asRules } from "./clock.ts";
import { asNumber, compare, type Ratio, ratio, times } from "./ratio.ts";

/** How a piece stood a tick: at work; held up (short of a part, or with nowhere to put what it made); or neither (no power, nothing to make), which is not counted. */
export const OUT = 0;
export const WORKED = 1;
export const WAITED = 2;
export type Stood = typeof OUT | typeof WORKED | typeof WAITED;

/** The ticks counted over: a minute of the yard's clock. */
export const MINUTE = 600;

/** What Match would set a piece to; or why it has nothing to set: it never worked, it never waited, or too little is counted yet. */
export type Matched =
  | { readonly is: "to"; readonly clock: Ratio }
  | { readonly is: "none" }
  | { readonly is: "even" }
  | { readonly is: "counting" };

/**
 * The share of its ticks a piece worked, as the ticks it worked of the ticks counted (`stood`, oldest
 * first; `whole`: a whole minute is counted), over whole turns where two are seen.
 */
export function shareOf(
  stood: readonly Stood[] | Uint8Array,
  whole: boolean,
): { readonly worked: number; readonly of: number } | "none" | "even" | "counting" {
  let [worked, of, last] = [0, 0, OUT as number];
  // The first and the last tick it took up work again after waiting, as places among the ticks counted, and what it had worked by each.
  let [first, firstWorked, latest, latestWorked] = [-1, 0, -1, 0];
  for (const s of stood) {
    if (s === OUT) continue;
    if (s === WORKED && last === WAITED) {
      if (first < 0) [first, firstWorked] = [of, worked];
      [latest, latestWorked] = [of, worked];
    }
    if (s === WORKED) worked++;
    of++;
    last = s;
  }
  if (worked === 0) return whole ? "none" : "counting";
  if (worked === of) return whole ? "even" : "counting";
  if (latest > first) return { worked: latestWorked - firstWorked, of: latest - first };
  return whole ? { worked, of } : "counting";
}

/** A percent the rules keep, at or over their least: the percent itself, or the nearest ten-thousandth of a percent where its fraction is past what they keep. */
function kept(percent: Ratio): Ratio {
  const least = ratio(CLOCK_LEAST);
  if (compare(percent, least) < 0) return least;
  return asRules(percent) ? percent : ratio(Math.round(asNumber(percent) * 10_000), 10_000);
}

/** What Match would set a piece at a clock (a percent) to, from how it stood (`shareOf`). */
export function matchOf(clock: Ratio, stood: readonly Stood[] | Uint8Array, whole: boolean): Matched {
  const share = shareOf(stood, whole);
  if (typeof share === "string") return { is: share };
  return { is: "to", clock: kept(times(clock, ratio(share.worked, share.of))) };
}

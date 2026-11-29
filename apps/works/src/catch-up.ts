/** Local simulation can resume many ticks behind Leaf. Yield between whole ticks, with every
 * grower and launch still counted. A yard that has reached its away limit has finished its run. */
import { stepTo, stillAt, type Yard } from "@sequoia-leaf/factory";

import { beginCounts, counting, noteTick } from "./counters.ts";

export function runOn(w: Yard, tick: number, until: number): boolean {
  const to = Math.min(tick, stillAt(w));
  if (w.tick >= to) return true;
  const counts = counting(w);
  if (counts) beginCounts(w);
  do {
    stepTo(w, w.tick + 1);
    if (counts) noteTick(w);
    if (w.tick >= to) return true;
  } while (performance.now() < until);
  return false;
}

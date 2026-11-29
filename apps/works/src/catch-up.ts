/**
 * The copy can come back many ticks behind Leaf (a tab away up to a minute). It runs on a whole tick
 * at a time until `until` (a `performance.now` moment) and then lets the frame go, the rest taken in
 * the frames after. Growers and launch pads are still counted at every tick (`counters.ts`). Where the
 * yard stands still is read again at every tick, as `stepTo` does.
 */
import { stepTo, stillAt, type Yard } from "@sequoia-leaf/factory";

import { beginCounts, counting, noteTick } from "./counters.ts";

/** Runs `w` toward `tick`; true once it is there (or standing still short of it), false when time ran out first. */
export function runOn(w: Yard, tick: number, until: number): boolean {
  const counts = counting(w);
  if (counts && w.tick < Math.min(tick, stillAt(w))) beginCounts(w);
  while (w.tick < Math.min(tick, stillAt(w))) {
    stepTo(w, w.tick + 1);
    if (counts) noteTick(w);
    if (w.tick < Math.min(tick, stillAt(w)) && performance.now() >= until) return false;
  }
  return true;
}

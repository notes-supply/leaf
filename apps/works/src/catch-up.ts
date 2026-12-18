/**
 * The copy can come back many ticks behind Leaf (a tab away up to a minute). It runs on a whole tick
 * at a time until `until` (a `performance.now` moment) and then lets the frame go, the rest taken in
 * the frames after. Growers and launch pads are still counted at every tick (`counters.ts`). Where the
 * yard stands still is read again at every tick, as `stepTo` does.
 */
import { type Lands, stepTo, stillAt, type Yard, yardAt, yardsOf } from "@sequoia-leaf/factory";
import { decodeSteps } from "@sequoia-leaf/factory/codec.ts";
import { wireSteps } from "@sequoia-leaf/factory/wire.ts";

import { beginCounts, counting, noteTick } from "./counters.ts";
import { layoutSteps, preparePlotLane } from "./layout.ts";

/** The first tick needs the plumbing of the home and every outpost. The page
 * draws the yard in view, but filled orders always arrive at the home gate. */
export function* readForPlay(
  text: string,
  lands: Lands,
  site: number | null = null,
  resume?: () => number,
): Generator<void, Yard | null> {
  const home = yield* decodeSteps(text, lands);
  if (home) {
    for (const y of yardsOf(home)) if (!y.wire) yield* wireSteps(y);
    const active = yardAt(home, site) ?? home;
    yield* layoutSteps(home);
    if (active !== home) yield* layoutSteps(active);
    yield* preparePlotLane(active);
    const until = resume?.() ?? home.tick;
    while (home.tick < Math.min(until, stillAt(home))) {
      stepTo(home, home.tick + 1);
      yield;
    }
  }
  return home;
}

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

/**
 * Runs a yard that is not the page's own (a neighbour's, `stills/`) toward `tick` by the rules alone:
 * nothing of the page's is counted or shown for its ticks (`counters.ts` and the rockets it starts are
 * the page's yard's). True once there or standing still short of it; false when time ran out first.
 */
export function stepOn(w: Yard, tick: number, until: number): boolean {
  while (w.tick < Math.min(tick, stillAt(w))) {
    stepTo(w, w.tick + 1);
    if (w.tick < Math.min(tick, stillAt(w)) && performance.now() >= until) return false;
  }
  return true;
}

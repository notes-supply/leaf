/**
 * A neighbour's yard in view runs: a yard held still that lies in the view or
 * within a screen of it is run on the page from where its still stands, by the rules' own tick
 * (`stepTo`), one tick a tick at the ordinary pace, purely to be looked at: its belts carry, its
 * machines work and puff and its lamps flicker, as your own yard's do. It is not the
 * truth and is never sent anywhere: Leaf's still is.
 *
 * - It starts from the still's state and clock: one that stood (out of range, or a frame's time spent)
 *   goes on from where it stands. Where its owner has been away long enough that Leaf stands their yard
 *   still (`stillAt`, the rules' away limit), it stands still there too.
 * - At most `RUN_MOST` run at once, those nearest the view, within `RUN_MS` of each frame; the rest
 *   stand as they are, and while the frame has no time for them (`live-gate.ts`) none of them runs.
 * - The yard you are in (the view's middle on its land, `yardIn`) is never one of the rest: it runs
 *   first, whatever the frame's time, within the same `RUN_MS`. Short of time it falls behind; it keeps
 *   what it is behind (up to `CATCH_MOST`) and makes it up as frames have time again.
 * - Leaf's next still for a yard that runs (`keepsRunning`): one the same in its owner's hand (the
 *   rules' `sameYardHand`: nothing done to it since but ticks) leaves the running copy alone; one its
 *   owner has had a hand in (a piece built or set, a return to a yard that stood still) replaces it
 *   at once, so what changes on screen is what they did.
 * - The running copy is the still's own yard, let go as the still is (`stopRunning`, by the stills'
 *   one way out). When you walk into a neighbour's yard, the watch's live state takes it over as
 *   another source of its ticks for the same yard (`RunSource`): one thing replacing another.
 */
import { drain, NONE, sameYardHand, stepTo, stillAt, TICK_MS, type Yard } from "@sequoia-leaf/factory";

import type { Box } from "../ground-source.ts";
import { fromCountry } from "../origin.ts";
import type { StillDrawn } from "./drawn.ts";

/** The most neighbours' yards run at once: those nearest the view. */
export const RUN_MOST = 4;
/** How many run at once as the page has it: `RUN_MOST`, or fewer (none, for a review page comparing frames). */
export const running = { most: RUN_MOST };
/** The most milliseconds a frame spends on their ticks; past it the rest wait, and fall behind rather than race. */
export const RUN_MS = 1;
/** How far behind the yard you are in may fall (ticks: a minute) and still catch up; further, it goes on from where it stands. */
export const CATCH_MOST = 600;
/** A yard that stood the frame before, or last ran longer ago than this (milliseconds: a page put away), goes on from where it stands. */
const RESUME_MS = 2000;
/** The frames run so far: a yard not run the frame before stood. */
const frames = { n: 0 };

/**
 * What moves a running yard on to a tick, within a frame's time (`until`, a moment of `clock`, the
 * page's `performance.now` or a test's): the rules' own tick here; the watch's live state once you
 * walk in (part two).
 */
export type RunSource = (
  y: Yard,
  tick: number,
  until: number,
  now: number,
  clock: () => number,
) => { readonly lead: number } | undefined;

/**
 * The rules' own tick, from where the still stands, as far as the frame's time allows. An outpost runs as its holder's
 * whole state does: its clock is its home's, and the rules tick a state from its home (`step`).
 */
export const byTheRules: RunSource = (y, tick, until, _now, clock) => {
  const home = y.home ?? y;
  while (home.tick < Math.min(tick, stillAt(home)) && clock() < until) stepTo(home, home.tick + 1);
  return undefined;
};

/** A running copy: the page's moment (`at`, milliseconds) its clock stood at `tick`, when and in which frame it last ran, and what moves it. */
interface Running {
  tick: number;
  at: number;
  last: number;
  frame: number;
  source: RunSource;
}
const runs = new WeakMap<Yard, Running>();

/** Whether a yard is running on the page. */
export const isRunning = (y: Yard): boolean => runs.has(y);

/** A still let go: its running copy stops with it. */
export const stopRunning = (y: Yard): boolean => runs.delete(y);

/** How far a still's land lies from the view, in page pixels: 0 where it meets it. */
export function farFrom(d: StillDrawn, view: Box): number {
  const at = fromCountry(d.at.x, d.at.y);
  const [w, h] = [d.yard.land.w * 16, d.yard.land.h * 16];
  const dx = Math.max(0, view.x - (at.x + w), at.x - (view.x + view.w));
  const dy = Math.max(0, view.y - (at.y + h), at.y - (view.y + view.h));
  return Math.hypot(dx, dy);
}

/**
 * A frame at `now` (the page's clock, milliseconds) with the view `view` (the page's pixels): the
 * stills shown that lie in it or within a screen of it, the nearest `RUN_MOST`, run on, each by its
 * source (`sourceOf`: the rules' ticks, or Leaf's word for the yard you walked into); the rest stand.
 * The yard you walked into (`walkedIn`) runs first, wherever it lies, and alone where `others` is
 * false. The frame's `RUN_MS` are read on `clock`: the page's `performance.now`, a test's own that it steps.
 */
export function runNeighbours(
  shown: readonly StillDrawn[],
  view: Box,
  now: number,
  clock: () => number,
  sourceOf: (d: StillDrawn) => RunSource = () => byTheRules,
  walkedIn: (d: StillDrawn) => boolean = () => false,
  others = true,
): void {
  const reach = Math.max(view.w, view.h);
  const near = shown
    .map((d) => ({ d, far: farFrom(d, view), first: walkedIn(d) }))
    .filter((n) => n.first || (others && n.far <= reach))
    .toSorted((a, b) => Number(b.first) - Number(a.first) || a.far - b.far)
    .slice(0, running.most)
    .map((n) => n.d);
  for (const d of shown) if (!near.includes(d)) Object.assign(d, { runs: false, lead: 0 });
  frames.n++;
  const until = clock() + RUN_MS;
  for (const d of near) runOne(d, now, until, clock, sourceOf(d), walkedIn(d));
}

/** The neighbour's yard whose land holds the middle of `view` (the page's pixels): the one you are in; null for none. */
export function yardIn(shown: readonly StillDrawn[], view: Box): StillDrawn | null {
  for (const d of shown) {
    const at = fromCountry(d.at.x, d.at.y);
    const { land } = d.yard;
    const [tx, ty] = [Math.floor((view.x + view.w / 2 - at.x) / 16), Math.floor((view.y + view.h / 2 - at.y) / 16)];
    if (tx >= 0 && ty >= 0 && tx < land.w && ty < land.h && (land.plot[ty * land.w + tx] ?? NONE) !== NONE) return d;
  }
  return null;
}

/**
 * A frame's neighbours' yards (`shown`), with the view `view` (the page's pixels): the one you are in (`yardIn`) runs
 * whatever the frame's time, first; the others only while the frame has the time for them (`live`, `live-gate.ts`).
 * Gives back those drawn live: every one shown while `live`, else the one you are in, if any.
 */
export function runInView(
  shown: readonly StillDrawn[],
  view: Box,
  live: boolean,
  now: number,
  clock: () => number,
): readonly StillDrawn[] {
  const here = yardIn(shown, view);
  runNeighbours(shown, view, now, clock, undefined, (d) => d === here, live);
  return live ? shown : here === null ? [] : [here];
}

/**
 * Runs one still on to `now`, one tick a tick, no further than the frame's time (`until`, on `clock`) lets it.
 * `catches`: the yard you are in, which makes up what it fell behind.
 */
function runOne(
  d: StillDrawn,
  now: number,
  until: number,
  clock: () => number,
  source: RunSource,
  catches: boolean,
): void {
  const y = d.yard;
  const had = runs.get(y);
  const goesOn = had !== undefined && had.frame === frames.n - 1 && now - had.last <= RESUME_MS;
  const r = goesOn ? had : { tick: y.tick, at: now, last: now, frame: 0, source };
  // Its source as it is now: the rules' ticks, or Leaf's word as you walk in (`watched.ts`), one replacing the other.
  r.source = source;
  runs.set(y, r);
  const dt = (now - r.last) / 1000;
  Object.assign(r, { last: now, frame: frames.n });
  const want = r.tick + Math.floor((now - r.at) / TICK_MS);
  const own = r.source(y, want, until, now, clock);
  // What its ticks made known is the owner's news, never the page's: let go of.
  if (y.news.length > 0) drain(y);
  // Behind (a frame's time spent) or standing still (its owner long away): it goes on from where it
  // stands; but the yard you are in keeps what it is behind, up to `CATCH_MOST`, and makes it up as
  // frames have time. A source with a clock of its own (Leaf's word, `watched.ts`) keeps its own, and says
  // how far into its next tick the yard is (`own`); the rules, taking over from it, go on from where it stands.
  const behind = want - y.tick;
  if (own !== undefined || (behind > 0 && (!catches || behind > CATCH_MOST)))
    Object.assign(r, { tick: y.tick, at: now });
  // Stopped at its owner's away limit, it is drawn standing: its clock stops with its ticks, so nothing
  // of a yard that makes nothing flickers or puffs. Its owner back, Leaf's next still runs again.
  d.runs = y.tick < stillAt(y);
  if (!d.runs) {
    d.lead = 0;
    return;
  }
  d.t += dt;
  d.lead = own?.lead ?? Math.min(1, Math.max(0, (now - r.at) / TICK_MS - (y.tick - r.tick)));
}

/**
 * Whether Leaf's new still of a yard that runs leaves the running copy alone: the yard is the same in
 * its owner's hand (`sameYardHand`, the rules' one answer, which Leaf's still's tag is made from too:
 * every piece of it as set, its plots, where its owner was last there, the research that sets its
 * rates), so it is the copy run on, and the copy runs on. Anything its owner did since, a setting
 * changed or a return to a yard that stood still, and the new still is taken. The yard is the
 * home's (`site` null): the page holds homes' stills.
 */
export function keepsRunning(copy: Yard, next: Yard, site: number | null = null): boolean {
  return isRunning(copy) && copy.land === next.land && sameYardHand(copy, next, site);
}

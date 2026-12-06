/**
 * A neighbour's yard in view runs (`docs/COUNTRY.md` 11): a yard held still that lies in the view or
 * within a screen of it is run on the page from where its still stands, by the rules' own tick
 * (`stepTo`), one tick a tick at the ordinary pace, purely to be looked at: its belts carry, its
 * machines work and puff, its lamps flicker, its smog eases, as your own yard's do. It is not the
 * truth and is never sent anywhere: Leaf's still is.
 *
 * - It starts from the still's state and clock and never catches up: one that stood (out of range, or
 *   a frame's time spent) goes on from where it stands. Where its owner has been away long enough
 *   that Leaf stands their yard still (`stillAt`, the rules' away limit), it stands still there too.
 * - At most `RUN_MOST` run at once, those nearest the view, within `RUN_MS` of each frame; the rest
 *   stand as they are.
 * - Leaf's next still for a yard that runs (`keepsRunning`): one with the same pieces (only its goods
 *   and counters have moved on) leaves the running copy alone; one with other pieces (its owner built
 *   or took something away) replaces it at once, so what changes on screen is what they did.
 * - The running copy is the still's own yard, let go as the still is (`stopRunning`, by the stills'
 *   one way out). When you walk into a neighbour's yard, the watch's live state takes it over as
 *   another source of its ticks for the same yard (`RunSource`): one thing replacing another.
 */
import { drain, stepTo, stillAt, TICK_MS, type Yard } from "@sequoia-leaf/factory";

import type { Box } from "../ground-source.ts";
import { fromCountry } from "../origin.ts";
import type { StillDrawn } from "./drawn.ts";

/** The most neighbours' yards run at once: those nearest the view. */
export const RUN_MOST = 4;
/** How many run at once as the page has it: `RUN_MOST`, or fewer (none, for a review page comparing frames). */
export const running = { most: RUN_MOST };
/** The most milliseconds a frame spends on their ticks; past it the rest wait, and fall behind rather than race. */
export const RUN_MS = 1;
/** A yard that stood the frame before, or last ran longer ago than this (milliseconds: a page put away), goes on from where it stands. */
const RESUME_MS = 2000;
/** The frames run so far: a yard not run the frame before stood. */
const frames = { n: 0 };

/**
 * What moves a running yard on to a tick, within a frame's time (`until`, a `performance.now`
 * moment): the rules' own tick here; the watch's live state once you walk in (part two).
 */
export type RunSource = (y: Yard, tick: number, until: number) => void;

/** The rules' own tick, from where the still stands, as far as the frame's time allows. */
export const byTheRules: RunSource = (y, tick, until) => {
  while (y.tick < Math.min(tick, stillAt(y)) && performance.now() < until) stepTo(y, y.tick + 1);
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
function farFrom(d: StillDrawn, view: Box): number {
  const at = fromCountry(d.at.x, d.at.y);
  const [w, h] = [d.yard.land.w * 16, d.yard.land.h * 16];
  const dx = Math.max(0, view.x - (at.x + w), at.x - (view.x + view.w));
  const dy = Math.max(0, view.y - (at.y + h), at.y - (view.y + view.h));
  return Math.hypot(dx, dy);
}

/**
 * A frame at `now` (the page's clock, milliseconds) with the view `view` (the page's pixels): the
 * stills shown that lie in it or within a screen of it, the nearest `RUN_MOST`, run on; the rest stand.
 */
export function runNeighbours(
  shown: readonly StillDrawn[],
  view: Box,
  now: number,
  source: RunSource = byTheRules,
): void {
  const reach = Math.max(view.w, view.h);
  const near = shown
    .map((d) => ({ d, far: farFrom(d, view) }))
    .filter((n) => n.far <= reach)
    .toSorted((a, b) => a.far - b.far)
    .slice(0, running.most)
    .map((n) => n.d);
  for (const d of shown) if (!near.includes(d)) Object.assign(d, { runs: false, lead: 0 });
  frames.n++;
  const until = performance.now() + RUN_MS;
  for (const d of near) runOne(d, now, until, source);
}

/** Runs one still on to `now`, one tick a tick, no further than `until` lets it. */
function runOne(d: StillDrawn, now: number, until: number, source: RunSource): void {
  const y = d.yard;
  const had = runs.get(y);
  const goesOn = had !== undefined && had.frame === frames.n - 1 && now - had.last <= RESUME_MS;
  const r = goesOn ? had : { tick: y.tick, at: now, last: now, frame: 0, source: had?.source ?? source };
  runs.set(y, r);
  d.t += (now - r.last) / 1000;
  Object.assign(r, { last: now, frame: frames.n });
  const want = r.tick + Math.floor((now - r.at) / TICK_MS);
  r.source(y, want, until);
  // What its ticks made known is the owner's news, never the page's: let go of.
  if (y.news.length > 0) drain(y);
  // Behind (a frame's time spent) or standing still (its owner long away): it goes on from where it stands.
  if (y.tick < want) Object.assign(r, { tick: y.tick, at: now });
  const moving = y.tick < stillAt(y);
  d.lead = moving ? Math.min(1, Math.max(0, (now - r.at) / TICK_MS - (y.tick - r.tick))) : 0;
  d.runs = true;
}

/** Whether two lists hold the same numbers in the same order. */
function same(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * Whether Leaf's new still of a yard that runs leaves the running copy alone: its pieces are the
 * running copy's (every tile's piece, its way, grade and span, the plots it owns and has cleared), so
 * only its goods and counters have moved on, and the copy runs on.
 */
export function keepsRunning(running: Yard, next: Yard): boolean {
  if (!isRunning(running) || running.land !== next.land) return false;
  return (
    same(running.kind, next.kind) &&
    same(running.dir, next.dir) &&
    same(running.grade, next.grade) &&
    same(running.span, next.span) &&
    same(running.plots, next.plots) &&
    same(running.cleared, next.cleared)
  );
}

import type { Course, Rounding } from "@sequoia-leaf/country/figure/course.ts";
import { DRIVE } from "@sequoia-leaf/country/figure/feel.ts";
import { STEP } from "@sequoia-leaf/country/figure/ticks.ts";
/**
 * The pony trap on its way's line, driven by itself (`trap.ts`, `#rails`): the line with its corners
 * rounded on arcs the trap can drive at the pace it has there, each kept clear of what stands by it
 * (`Course.rounded`), where it is along that line, and which way to head, on it or back onto it.
 */
import type { Place, Solid } from "@sequoia-leaf/factory";

import { TRAP_ROOM } from "./trap-way.ts";

/**
 * The fastest pace from which the trap, braking at its brake's rate (`DRIVE.brake`) a step at a time
 * (`STEP`), comes down to `pace` over `d` pixels: the curve of its own steps, sqrt((pace + h)² + 2·brake·d) − h,
 * h half a step's braking. Not the smooth curve, sqrt(pace² + 2·brake·d), which near its point asks more of
 * a step than the brake gives: braking by that one, it came to a corner it turns at, or to its end, a step
 * late, and stood from 30 to 80 px/s at once.
 */
export function brakedFrom(pace: number, d: number): number {
  const h = (DRIVE.brake * STEP) / 2;
  return Math.sqrt((pace + h) ** 2 + 2 * DRIVE.brake * Math.max(0, d)) - h;
}

/**
 * How far a corner of its way may be rounded, driven by itself, in pixels: its pace into a sharp corner
 * (`Course.bendPace`) is the pace of the arc round it within this of its point, a right angle at 116 px/s
 * and a hairpin at a crawl, so that it pulls up and turns round there, never loops round it. Three quarters
 * of a lane's half-breadth: it keeps to the ground a lane is laid on.
 */
export const CUT = 12;

/**
 * How the trap's way's corners are rounded for it to drive (`Course.rounded`): on its widest circle, or on
 * the arc within `CUT` of the corner's point, whichever is tighter, keeping `TRAP_ROOM` from what is solid;
 * a hairpin, or a corner it could round only tighter than `least`, kept as a point, to stand and turn at;
 * `from`, where it is along its way (`Rounding.from`).
 */
export function trapRounding(solid: Solid, least: number, from?: number): Rounding {
  return { radius: trapRadius, least, solid, room: TRAP_ROOM, ...(from === undefined ? {} : { from }) };
}
const trapRadius = (turn: number): number =>
  turn >= DRIVE.back ? 0 : Math.min(DRIVE.circle, CUT / (1 / Math.cos(turn / 2) - 1));

/**
 * Off its way's line (set down beside it, or rolled on past where its way was planned from), driven by
 * itself, the trap heads back onto the line a little ahead: within `HOLD` pixels of a line that bends no
 * tighter than its circle at its pace, a chord's sagitta on (√(8·r·HOLD)).
 */
const HOLD = 2;
export const aimAhead = (pace: number): number =>
  Math.max(12, Math.sqrt(8 * Math.min(pace / DRIVE.turn, DRIVE.circle) * HOLD));

/** Where the trap is along its way's line (`Course`, `of`) while it is on it. */
export interface Rail {
  readonly of: Course;
  at: number;
}

/** Where a trap at `p` is along its way's line: as it was while on that line, or where it comes onto it (within a pixel); null while off it. */
export function railOn(rail: Rail | null, course: Course, p: Place): Rail | null {
  if (rail?.of === course) return rail;
  const w = course.where(p);
  return w.off < 1 ? { of: course, at: w.along } : null;
}

/**
 * Which way a trap at `p` is asked to head along its course, and how far off the point it heads for is: on
 * its line (`rail`), the way that line goes on from there (rounded, `how`); off it, toward a point of the line
 * `ahead` on from the nearest, to come back onto it.
 */
export function headingOf(
  course: Course,
  rail: Rail | null,
  p: Place,
  ahead: number,
  how: Rounding,
): { readonly angle: number; readonly aim: number } {
  const [from, to] =
    rail === null
      ? [p, course.rounded(course.where(p).along + ahead, how)]
      : [course.rounded(rail.at, how), course.rounded(rail.at + 0.5, how)];
  return { angle: Math.atan2(to.y - from.y, to.x - from.x), aim: Math.hypot(to.x - p.x, to.y - p.y) };
}

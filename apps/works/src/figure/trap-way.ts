import {
  ALL_LAND,
  clearAlong,
  drain,
  type LandAsk,
  landAt,
  REACH,
  type Search,
  spent,
} from "@sequoia-leaf/country/figure/asking.ts";
import { Course } from "@sequoia-leaf/country/figure/course.ts";
/**
 * A way planned for the pony trap going somewhere by itself (`trap.ts`): along its stops in turn,
 * straight where the trap's own room is clear, else round whatever is solid by a search that keeps that
 * room (`way.ts`); the stops are those a tap gives (`route.ts`: lanes and roads first, leaving them as
 * late as it can). And what is solid once something has stopped the trap on its way (`Stuck`).
 */
import { type Place, type Solid, unsound } from "@sequoia-leaf/factory";
import { IN_THE_WAY } from "@sequoia-leaf/land";

import { wayTo } from "./way.ts";

/** The room a trap's way keeps from what is solid, in pixels: more than a walker's feet, so it never brushes a trunk. */
export const TRAP_ROOM = 5;
/** How far round where something stopped the trap is counted solid, in pixels. */
const STOPPED = 10;

/**
 * A way planned: its line, whether it leads to the last stop ("whole") or as near as a search came
 * ("near"), how many stops it reaches, and whether it was cut for its length (`cut`: clear on, or stops
 * going on past `PLAN_MOST`), to be planned on well before its end as the land ahead comes.
 */
export interface Planned {
  readonly course: Course;
  readonly whole: "whole" | "near";
  readonly reached: number;
  /** How far along its course each stop it reaches is, in pixels. */
  readonly stopsAt: readonly number[];
  readonly cut: boolean;
}

/** How far ahead along its course the trap's nearest point is looked for (`Course`): about its arc round a corner at a bend's pace. */
const PASS = 64;

/**
 * The trap's way from `at` to a stop: straight where its room is clear that far, else round what is solid
 * (`wayTo`, as near as a search of `most` squares comes, `whole` false); or, the straight line clear as far
 * as is judged at once (`REACH`) but going on, that far (`ahead`).
 */
function* legTo(
  solid: Solid,
  land: LandAsk,
  at: Place,
  stop: Place,
  most: number,
): Search<{ readonly points: Place[]; readonly whole: boolean; readonly ahead: boolean }> {
  const straight = yield* clearAlong(solid, land, at, stop, TRAP_ROOM);
  if (straight.why === null) return { points: [straight.to], whole: straight.to === stop, ahead: straight.to !== stop };
  return { ...(yield* wayTo(solid, land, at, stop, most, TRAP_ROOM)), ahead: false };
}

/** Whether the trap has room at a stop (`TRAP_ROOM`), its land waited for. */
function* roomAt(solid: Solid, land: LandAsk, at: Place): Search<boolean> {
  yield* landAt(land, at.x, at.y);
  return unsound(solid, at.x, at.y, TRAP_ROOM) === null;
}

/** How many stops are planned on in a turn of the frame's share once it is spent (`trapWayTo`). */
const STOPS_A_TURN = 8;
/** The most of a way planned at once along its stops, in pixels: a long road's stops are planned on as the trap comes. */
const PLAN_MOST = 2 * REACH;

/** The way from `from` along the stops, found at once over a solid all there as it is read (`trapWayTo`). */
export function planTrapWay(solid: Solid, from: Place, stops: readonly Place[], most: number): Planned | null {
  return drain(trapWayTo(solid, ALL_LAND, from, stops, most));
}

/**
 * The way from `from` along the stops, as a search made over frames over `land`, whose solid it waits
 * for (`asking.ts`); null where there is no way at all to the first of them it can reach.
 */
export function* trapWayTo(
  solid: Solid,
  land: LandAsk,
  from: Place,
  stops: readonly Place[],
  most: number,
): Search<Planned | null> {
  const points: Place[] = [];
  const stopsAt: number[] = [];
  let [at, reached, long] = [from, 0, 0];
  const near = (cut: boolean): Planned => ({
    course: new Course(from, points, PASS),
    whole: "near",
    reached,
    stopsAt,
    cut,
  });
  // A stop passed over is reached where the way has come to, so each stop reached keeps its own place in
  // `stopsAt` (the trap's count of stops passed, `passedOf`, and where it plans on from, `reached`).
  const passOver = (): void => {
    reached++;
    stopsAt.push(long);
  };
  for (const [k, stop] of stops.entries()) {
    // A few stops a turn (they lie a few tiles apart, `route.ts`), its share of the frame spent: as much as one
    // stretch between a road's own points was, before its stops lay so near.
    if (k % STOPS_A_TURN === 0 && spent()) yield "slice";
    // Far enough planned at once, its stops going on: planned on as it comes.
    if (long >= PLAN_MOST && reached > 0) return near(true);
    // A stop on the way's line where the trap has no room (a square's well on the middle of its square):
    // passed over for the next, a few tiles on (`route.ts`); never the last, the place it is going to.
    if (k + 1 < stops.length && !(yield* roomAt(solid, land, stop))) {
      passOver();
      continue;
    }
    const way = yield* legTo(solid, land, at, stop, most);
    // Clear only as far ahead as is judged at once (`REACH`): it leads there, and is planned on well before its end.
    if (way.ahead) {
      points.push(...way.points);
      return near(true);
    }
    if (way.points.length === 0) {
      // No way to the last, the place it goes to: a way that ends short, said as one (as near as it gets), never one that leads there.
      if (k + 1 === stops.length) return points.length === 0 ? null : near(false);
      passOver();
      continue;
    }
    for (const p of way.points) [long, at] = [long + Math.hypot(p.x - at.x, p.y - at.y), p];
    points.push(...way.points);
    if (!way.whole) return near(false);
    reached++;
    stopsAt.push(long);
  }
  return wholeWay(from, points, reached, stopsAt);
}

/** A way that leads all the way, ending on a whole pixel, as anything at rest stands; none where it has no points. */
function wholeWay(from: Place, points: Place[], reached: number, stopsAt: number[]): Planned | null {
  const end = points.at(-1);
  if (end === undefined) return null;
  points[points.length - 1] = { x: Math.round(end.x), y: Math.round(end.y) };
  return { course: new Course(from, points, PASS), whole: "whole", reached, stopsAt, cut: false };
}

/** What is solid, and round a place where something stopped the trap. */
export class Stuck implements Solid {
  readonly #inner: Solid;
  readonly #at: Place;

  constructor(inner: Solid, at: Place) {
    this.#inner = inner;
    this.#at = at;
  }

  at(x: number, y: number): string | null {
    return this.#inner.at(x, y) ?? (Math.hypot(x - this.#at.x, y - this.#at.y) < STOPPED ? IN_THE_WAY : null);
  }

  version(): number {
    return this.#inner.version();
  }
}

/**
 * A way it is driven by itself: the line, where it ends, the stops it was sent along, and how it is
 * getting on. Its course was planned along the stops from `base` and reaches those before `next`; the
 * rest are planned on as it comes. Where the stops end short of where it was sent (`goal`: the far
 * town's part had not come), the way on from their end is looked for there (`onward`).
 */
export interface Route {
  readonly course: Course;
  /** What it plans by, the places it has been stopped on this way, and the most squares a search looks at. */
  readonly solid: Solid;
  readonly stopped: readonly Place[];
  readonly most: number;
  /** Whether a way that leads only part of the way has been found to go no nearer: its end is as near as the trap gets. */
  last: boolean;
  readonly stops: readonly Place[];
  readonly base: number;
  readonly next: number;
  /** How far along its course each stop from `base` to `next` lies, in pixels: what it has passed is by how far it has come, never by which stop is nearest. */
  readonly stopsAt: readonly number[];
  readonly goal: Place;
  readonly short: boolean;
  readonly onward: Onward | null;
  readonly whole: boolean;
  /** Whether its course was cut for its length, its stops going on (`trap-way.ts`): planned on well before its end. */
  readonly cut: boolean;
  nearest: number;
  lost: number;
  again: number;
  /** The stop it was planned again from last: once it is `AGAIN_PAST` stops past it, it was getting on, and may be stopped as often again. */
  againAt: number;
  /** Where it was, and how many stops it had passed, when it was last planned again from where it was stopped: from there again it would only find the same way. */
  tried: { readonly at: Place; readonly passed: number } | null;
}

/** A way found for it to drive by itself: the way planned, the stops it was planned along, and whether they end short of where it was sent. */
export interface Found {
  readonly plan: Planned;
  readonly stops: readonly Place[];
  readonly short?: boolean;
}

/** The way on from where a way's stops ended short (`Route.onward`): looked for from the trap's place. */
export type Onward = (from: Place) => Search<Found | null>;

/** How its drive by itself is going, as a rider sees it (`Trap.onWay`): for a proof that holds it (`test/drives.ts`). */
export interface OnWay {
  /** Which course it is on this drive (a new one only where it plans again from where it was stopped), and how far along it it has come, in pixels: on one course, only growing. */
  readonly course: number;
  readonly along: number;
  /** How many ways have been joined on after that course's end (`Course.joins`): its line longer for a way joined, not for anything else. */
  readonly joins: number;
  /** Its course's points (`Course.line`). */
  readonly line: readonly Place[];
}

/** How far a trap at `at` has to go along a way it drives (`Trap.wayLeft`): its course left, then its stops still to plan on through, straight between them, and on to the place where they end short of it. */
export function wayLeftOf(r: Route, at: Place): number {
  const [end, next, last] = [r.course.end, r.stops[r.next], r.stops.at(-1)];
  const left = r.course.left(at);
  const on = next === undefined ? 0 : Math.hypot(next.x - end.x, next.y - end.y) + (restOf(r.stops)[r.next] ?? 0);
  const from = next === undefined || last === undefined ? end : last;
  return left + on + (r.short ? Math.hypot(r.goal.x - from.x, r.goal.y - from.y) : 0);
}

/** Each stop's way on to the last stop, in pixels, worked out once for a way's stops (read every frame by the bar). */
const RESTS = new WeakMap<readonly Place[], Float64Array>();
function restOf(stops: readonly Place[]): Float64Array {
  const kept = RESTS.get(stops);
  if (kept !== undefined) return kept;
  const rest = new Float64Array(stops.length);
  for (let k = stops.length - 2; k >= 0; k--) {
    const [a, b] = [stops[k], stops[k + 1]];
    rest[k] = (rest[k + 1] ?? 0) + (a === undefined || b === undefined ? 0 : Math.hypot(b.x - a.x, b.y - a.y));
  }
  RESTS.set(stops, rest);
  return rest;
}

/** How many of a way's stops lie at or behind `gone` along its course (`stopsAt`, in order): by halving. */
export function passedOf(stopsAt: readonly number[], gone: number): number {
  let [lo, hi] = [0, stopsAt.length];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((stopsAt[mid] ?? Infinity) <= gone) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** A way to drive by itself, as planned along stops (`f`), to `goal`: from its start, nothing yet passed, stopped at, or tried again. */
export function routeOf(solid: Solid, f: Found, most: number, goal: Place, onward: Onward | null): Route {
  return {
    course: f.plan.course,
    solid,
    stopped: [],
    most,
    last: false,
    stops: f.stops,
    base: 0,
    next: f.plan.reached,
    stopsAt: f.plan.stopsAt,
    goal,
    short: f.short === true,
    onward,
    whole: f.plan.whole === "whole",
    cut: f.plan.cut,
    nearest: Infinity,
    lost: 0,
    again: 0,
    againAt: 0,
    tried: null,
  };
}

/**
 * A way planned again from where the trap was stopped (`plan`, along the stops from `from` on), over what
 * stopped it (`blocking`, every place it was stopped on this way): how far along its stops it reaches, how
 * often it has been planned again, and where it was and what it had passed when it was (`tried`).
 */
export function triedAgain(
  r: Route,
  plan: Planned,
  a: { readonly from: number; readonly blocking: Solid; readonly stopped: readonly Place[]; readonly here: Place },
): Route {
  return {
    ...r,
    course: plan.course,
    whole: plan.whole === "whole",
    cut: plan.cut,
    base: a.from,
    next: a.from + plan.reached,
    stopsAt: plan.stopsAt,
    solid: a.blocking,
    stopped: a.stopped,
    nearest: Infinity,
    lost: 0,
    again: r.again + 1,
    againAt: a.from,
    tried: { at: a.here, passed: a.from },
  };
}

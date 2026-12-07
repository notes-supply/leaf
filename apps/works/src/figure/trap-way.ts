/**
 * A way planned for the pony trap going somewhere by itself (`trap.ts`): along its stops in turn,
 * straight where the trap's own room is clear, else round whatever is solid by a search that keeps that
 * room (`way.ts`); the stops are those a tap gives (`route.ts`: lanes and roads first, leaving them as
 * late as it can). And what is solid once something has stopped the trap on its way (`Stuck`).
 */
import type { Place, Solid } from "@sequoia-leaf/factory";
import { IN_THE_WAY } from "@sequoia-leaf/land";

import { ALL_LAND, clearAlong, drain, type LandAsk, REACH, type Search, spent } from "./asking.ts";
import { Course } from "./course.ts";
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
  readonly cut: boolean;
}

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
  let [at, reached, long] = [from, 0, 0];
  const near = (cut: boolean): Planned => ({ course: new Course(from, points), whole: "near", reached, cut });
  for (const stop of stops) {
    if (spent()) yield "slice";
    // Far enough planned at once, its stops going on: planned on as it comes.
    if (long >= PLAN_MOST && reached > 0) return near(true);
    const straight = yield* clearAlong(solid, land, at, stop, TRAP_ROOM);
    // Clear only as far ahead as is judged at once (`REACH`): it leads there, and is planned on well before its end.
    if (straight.why === null && straight.to !== stop) {
      points.push(straight.to);
      return near(true);
    }
    const way =
      straight.why === null ? { points: [stop], whole: true } : yield* wayTo(solid, land, at, stop, most, TRAP_ROOM);
    const end = way.points.at(-1);
    if (end === undefined) continue;
    for (const p of way.points) [long, at] = [long + Math.hypot(p.x - at.x, p.y - at.y), p];
    points.push(...way.points);
    if (!way.whole) return near(false);
    reached++;
  }
  const end = points.at(-1);
  // A way ends on a whole pixel, as anything at rest stands.
  if (end !== undefined) points[points.length - 1] = { x: Math.round(end.x), y: Math.round(end.y) };
  return end === undefined ? null : { course: new Course(from, points), whole: "whole", reached, cut: false };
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

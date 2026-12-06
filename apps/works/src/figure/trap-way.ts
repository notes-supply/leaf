/**
 * A way planned for the pony trap going somewhere by itself (`trap.ts`): along its stops in turn,
 * straight where the trap's own room is clear, else round whatever is solid by a search that keeps that
 * room (`way.ts`); the stops are those a tap gives (`route.ts`: lanes and roads first, leaving them as
 * late as it can). And what is solid once something has stopped the trap on its way (`Stuck`).
 */
import { blocked, type Place, type Solid } from "@sequoia-leaf/factory";
import { IN_THE_WAY } from "@sequoia-leaf/land";

import { Course } from "./course.ts";
import { findWay } from "./way.ts";

/** The room a trap's way keeps from what is solid, in pixels: more than a walker's feet, so it never brushes a trunk. */
export const TRAP_ROOM = 5;
/** How far round where something stopped the trap is counted solid, in pixels. */
const STOPPED = 10;

/** A way planned: its line, whether it leads to the last stop ("whole") or as near as a search came ("near"), and how many stops it reaches. */
export interface Planned {
  readonly course: Course;
  readonly whole: "whole" | "near";
  readonly reached: number;
}

/** The way from `from` along the stops; null where there is no way at all to the first of them it can reach. */
export function planTrapWay(solid: Solid, from: Place, stops: readonly Place[], most: number): Planned | null {
  const points: Place[] = [];
  let [at, reached] = [from, 0];
  for (const stop of stops) {
    if (blocked(solid, at.x, at.y, stop.x, stop.y, TRAP_ROOM) === null) {
      points.push(stop);
      [at, reached] = [stop, reached + 1];
      continue;
    }
    const way = findWay(solid, at, stop, most, TRAP_ROOM);
    const end = way.points.at(-1);
    if (end === undefined) continue;
    points.push(...way.points);
    at = end;
    if (!way.whole) return { course: new Course(from, points), whole: "near", reached };
    reached++;
  }
  const end = points.at(-1);
  // A way ends on a whole pixel, as anything at rest stands.
  if (end !== undefined) points[points.length - 1] = { x: Math.round(end.x), y: Math.round(end.y) };
  return end === undefined ? null : { course: new Course(from, points), whole: "whole", reached };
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

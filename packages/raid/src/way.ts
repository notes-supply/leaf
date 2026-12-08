import type { Roster } from "./content/catalog.ts";
import { TRAILS } from "./content/rooms.ts";
import {
  type Course,
  type CourseId,
  COURSES,
  type CourseSpec,
  type Pool,
  type Slot,
  type Way,
} from "./content/ways.ts";
import { readRoster } from "./own.ts";

export type { Figures, Roster } from "./content/catalog.ts";
export type { Across, Course, CourseId, CourseSpec, Pool, Slot, Way } from "./content/ways.ts";
export { COURSES, wayWords } from "./content/ways.ts";

export const COURSE_IDS: readonly CourseId[] = ["trail", "wilds", "deep"];
const POOLS: readonly Pool[] = ["fair", "own"];

export const wayOn = (course: Course, roster: Roster | null = null): Way => ({
  course,
  figures: roster ? { pool: "own", roster } : { pool: "fair" },
});
export const onTrail = (trail: number, roster: Roster | null = null): Way => wayOn({ id: "trail", trail }, roster);

export const onTrailThere = (way: Way): Way =>
  way.course.id === "trail"
    ? { ...way, course: { id: "trail", trail: Math.min(TRAILS.length - 1, Math.max(0, Math.trunc(way.course.trail))) } }
    : way;

export const courseOf = (way: Way): CourseSpec => COURSES[way.course.id];
export const slotOf = (way: Way): Slot => courseOf(way).slot;
export const trailOf = (way: Way): number => (way.course.id === "trail" ? way.course.trail : 0);
export const offered = (way: Way): boolean => courseOf(way).pools.includes(way.figures.pool);

export type RunRef = { readonly at: "table"; readonly slot: Slot } | { readonly at: "sitting"; readonly id: string };

export const payKey = (ref: RunRef, n: number): string =>
  ref.at === "sitting" ? `sitting:${ref.id}:seat:${n}` : ref.slot === "endless" ? `endless:${n}` : `run:${n}`;

export type Span = "ever" | "week";

export interface Lanes {
  board(room: number): string | null;
  held(room: number): string | null;
  heldRoom(slot: string): number | null;
  depth(span: Span): string | null;
}

export function lanes(way: Way): Lanes {
  const spec = courseOf(way);
  const own = way.figures.pool === "own";
  const id = way.course.id;
  const held = typeof spec.across === "object" ? `${id}${own ? ".own" : ""}:` : null;
  return {
    board: (room) => (spec.across === "met" ? `${own ? "own" : "board"}:${trailOf(way)}:${room}` : null),
    held: (room) => (held === null ? null : `${held}${room}`),
    heldRoom: (slot) => {
      const room = held !== null && slot.startsWith(held) ? slot.slice(held.length) : "";
      return /^\d{1,4}$/.test(room) ? Number(room) : null;
    },
    depth: (span) => (spec.last === Infinity ? `depth:${own ? "own." : ""}${id}:${span}` : null),
  };
}

export interface Counts {
  readonly almanac: boolean;
  readonly tally: boolean;
  readonly deepest: boolean;
  readonly levelsMet: boolean;
}
export function counts(way: Way): Counts {
  const fair = way.figures.pool === "fair";
  const endless = courseOf(way).last === Infinity;
  return { almanac: fair && !endless, tally: fair, deepest: endless, levelsMet: !fair };
}

export interface WayLogged {
  readonly course: CourseId;
  readonly trail: number;
  readonly pool: Pool;
}
export const wayLogged = (way: Way): WayLogged => ({
  course: way.course.id,
  trail: trailOf(way),
  pool: way.figures.pool,
});

export type OldWay = "main" | "own" | "wilds" | "deep";
export const oldWayOf = (way: Way): OldWay =>
  way.course.id === "trail" ? (way.figures.pool === "own" ? "own" : "main") : way.course.id;

const isCourseId = (v: unknown): v is CourseId => COURSE_IDS.some((id) => id === v);
const isPool = (v: unknown): v is Pool => POOLS.some((p) => p === v);
const whole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 999;

export function wayOfLogged(v: Readonly<Record<string, unknown>>): Said | null {
  const trail = whole(v.trail) ? v.trail : null;
  const before = saidBefore(v, trail);
  const course = v.course ?? before?.course;
  const pool = v.pool ?? before?.pool;
  if (!isCourseId(course) || !isPool(pool)) return null;
  return { course, trail: v.course == null ? (before?.trail ?? trail) : trail, pool };
}
type Said = Omit<WayLogged, "trail"> & { trail: number | null };
function saidBefore(v: Readonly<Record<string, unknown>>, trail: number | null): Said | null {
  const old = v.way ?? (v.endless === "wilds" || v.endless === "deep" ? v.endless : v.own === true ? "own" : "main");
  if (old === "main" || old === "own") return { course: "trail", trail, pool: old === "own" ? "own" : "fair" };
  return old === "wilds" || old === "deep" ? { course: old, trail: trail ?? 0, pool: "fair" } : null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function readWay(v: unknown): Way | null {
  if (!isRecord(v) || !isRecord(v.course) || !isRecord(v.figures)) return null;
  const { course, figures } = v;
  const kept: Course | null =
    course.id === "trail"
      ? whole(course.trail)
        ? { id: "trail", trail: course.trail }
        : null
      : course.id === "wilds" || course.id === "deep"
        ? { id: course.id }
        : null;
  if (kept === null) return null;
  if (figures.pool === "fair") return wayOn(kept);
  const roster = figures.pool === "own" ? readRoster(figures.roster) : null;
  return roster ? wayOn(kept, roster) : null;
}

// A run kept before runs kept a way (a table before version 8, a sitting before version 4) has it read from the three fields it kept instead.
export function oldRunWay(trail: unknown, own: unknown, endless: unknown): Way | null {
  if (!whole(trail)) return null;
  const roster = own === undefined || own === null ? null : readRoster(own);
  if (roster === null && own !== undefined && own !== null) return null;
  if (endless === undefined || endless === null) return onTrail(trail, roster);
  return (endless === "wilds" || endless === "deep") && roster === null ? wayOn({ id: endless }) : null;
}

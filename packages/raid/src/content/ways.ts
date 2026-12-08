import type { Figures } from "./catalog.ts";
import { CYCLE, ENDLESS } from "./endless.ts";
import { ROOM_COUNT, ROOMS, type RoomSpec, TRAILS } from "./rooms.ts";

export type Slot = "main" | "endless";
export type Course =
  { readonly id: "trail"; readonly trail: number } | { readonly id: "wilds" } | { readonly id: "deep" };
export type CourseId = Course["id"];
export type Pool = Figures["pool"];
export interface Way {
  readonly course: Course;
  readonly figures: Figures;
}

export type Across = "met" | "regular" | { readonly held: { readonly from: number } };

interface Fought {
  readonly bossesPast: number;
}

export interface CourseSpec {
  readonly slot: Slot;
  readonly rooms: (at: number) => RoomSpec | undefined;
  readonly last: number;
  readonly grows: (at: number) => number;
  readonly chairs: (fought: Fought) => number;
  readonly binds: "none" | "wing";
  readonly across: Across;
  readonly paysThrough: number;
  readonly pools: readonly Pool[];
  readonly name: string;
}

export const roomAt = (room: number): RoomSpec | undefined =>
  room < ROOM_COUNT ? ROOMS[room] : CYCLE[(room - ROOM_COUNT) % CYCLE.length];

export const grownAt = (room: number): number =>
  room < ROOM_COUNT ? 100 : 100 * (1 + ENDLESS.grows / 100) ** (room - ROOM_COUNT + 1);

const bossChairs = (fought: Fought): number => Math.min(ENDLESS.chairs, fought.bossesPast);

const ENDLESS_ROOMS = { slot: "endless", rooms: roomAt, last: Infinity, grows: grownAt, chairs: bossChairs } as const;

export const COURSES: { readonly [K in CourseId]: CourseSpec } = {
  trail: {
    slot: "main",
    rooms: roomAt,
    last: ROOM_COUNT - 1,
    grows: () => 100,
    chairs: () => 0,
    binds: "none",
    across: "met",
    paysThrough: ROOM_COUNT,
    pools: ["fair", "own"],
    name: "The trails",
  },
  wilds: {
    ...ENDLESS_ROOMS,
    binds: "wing",
    across: "regular",
    paysThrough: ROOM_COUNT,
    pools: ["fair", "own"],
    name: "The Wilds",
  },
  deep: {
    ...ENDLESS_ROOMS,
    binds: "none",
    across: { held: { from: ENDLESS.heldFrom } },
    paysThrough: ROOM_COUNT,
    pools: ["fair", "own"],
    name: "The Deep Woods",
  },
};

export function wayWords(way: Way): { name: string; figures: string } {
  const { course, figures } = way;
  return {
    name: course.id === "trail" ? (TRAILS[course.trail]?.name ?? COURSES.trail.name) : COURSES[course.id].name,
    figures: figures.pool === "own" ? "Your figures" : "All figures",
  };
}

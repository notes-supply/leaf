import { ROOMS, type RoomSpec } from "./rooms.ts";

export const ENDLESS_WAYS = ["wilds", "deep"] as const;
export type EndlessWay = (typeof ENDLESS_WAYS)[number];
export const isEndlessWay = (v: unknown): v is EndlessWay => ENDLESS_WAYS.some((way) => way === v);

export const ENDLESS = {
  grows: 5,
  chairs: 3,
  heldFrom: 15,
  spar: { spent: 35, spentGrows: 10, components: 4, componentsEvery: 1 },
} as const;

export const CYCLE: readonly RoomSpec[] = ROOMS;

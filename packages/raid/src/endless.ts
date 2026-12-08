import { boonNumber } from "./content/boons.ts";
import { catalogOf } from "./content/catalog.ts";
import { ENDLESS } from "./content/endless.ts";
import { MAX_LEVEL, ROOM_COUNT, type SparStrength } from "./content/rooms.ts";
import { roomAt } from "./content/ways.ts";
import { type Recorded, totalsOf } from "./record.ts";
import type { Run } from "./run.ts";
import { courseOf, type Way } from "./way.ts";

export type { EndlessWay } from "./content/endless.ts";
export { grownAt, roomAt } from "./content/ways.ts";

interface OnWay {
  readonly way: Way;
}

export const lastRoom = (run: OnWay): number => courseOf(run.way).last;

function bossesBefore(room: number): number {
  let n = 0;
  for (let at = ROOM_COUNT; at < room && n < ENDLESS.chairs; at++) if (roomAt(at)?.kind === "boss") n++;
  return n;
}

export const chairsOf = (run: Recorded): number => courseOf(run.way).chairs(totalsOf(run));

export function sparAt(room: number): SparStrength {
  const own = roomAt(room)?.spar;
  if (room < ROOM_COUNT && own) return own;
  const past = room - ROOM_COUNT;
  const { spar } = ENDLESS;
  return {
    level: MAX_LEVEL + bossesBefore(room),
    spent: spar.spent + spar.spentGrows * past,
    components: spar.components + Math.floor(past / spar.componentsEvery),
    anyStars: true,
  };
}

export function isHeld(run: OnWay, room: number): boolean {
  const { across, rooms } = courseOf(run.way);
  return typeof across === "object" && room >= across.held.from && rooms(room)?.kind === "spar";
}

export const extraChairs = (run: Pick<Run, "boons" | "era"> & Recorded): number =>
  (run.boons.includes("extrachair") ? boonNumber(catalogOf(run), "extrachair", "more") : 0) + chairsOf(run);

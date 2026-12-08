import { FIGHT } from "../content/rooms.ts";
import { distance } from "../hex.ts";
import type { Fight, FightEvent } from "./types.ts";

export const HZ = FIGHT.hz;
export const secs = (seconds: number): number => Math.round(seconds * HZ);
export const FOREVER = Number.MAX_SAFE_INTEGER;

export const emit = (f: Fight, ev: FightEvent): void => {
  f.out.push(ev);
};
export const later = (f: Fight, ticks: number, land: () => void): void => {
  f.pending.push({ at: f.tick + Math.max(1, ticks), land });
};
export const flight = (from: number, to: number): number => Math.max(1, distance(from, to)) * FIGHT.flight;

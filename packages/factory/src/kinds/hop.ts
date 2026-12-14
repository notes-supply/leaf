/** An Arm starts one tile back and drops two ahead. Each extra tile costs four ticks
 * at grade I. All three grades and their clocks work in whole half-ticks. */
import type { Item } from "../tables.ts";
import type { Yard } from "../yard.ts";

export const HOP_REACHES = [1, 2, 3] as const;
export type HopReach = (typeof HOP_REACHES)[number];
export interface Hop {
  /** Tiles behind the base. Reach counts tiles skipped ahead, as in existing plans. */
  readonly pickup?: HopReach;
  readonly reach?: HopReach;
  /** Leave a choice alone if absent. Null clears it. */
  readonly item?: Item | null;
}

export const isHopReach = (v: unknown): v is HopReach => v === 1 || v === 2 || v === 3;

/** The Arm has no ways. In its ways byte, ins holds the extra tiles ahead, shut the extra tiles behind. */
export const reachForHop = (extra: number | undefined): HopReach => (extra === 2 ? 3 : extra === 1 ? 2 : 1);
export const hopReach = (y: Pick<Yard, "ins">, i: number): HopReach => reachForHop(y.ins[i]);
export const hopPickup = (y: Pick<Yard, "shut">, i: number): HopReach => reachForHop(y.shut[i]);
export const hopWork = (reach: HopReach, pickup: HopReach = 1): number => 8 * (reach + pickup);

/** A change of pickup applies to the next item. If the fingers already hold
 * something, the two spare bits in the ways byte remember where it came from. */
export function flightPickup(y: Yard, i: number): HopReach {
  const started = y.first[i];
  return isHopReach(started) ? started : hopPickup(y, i);
}

export function pickupTo(y: Yard, i: number, r: number, extra: number, none: number): void {
  if (y.holders.also[r] !== none) {
    const started = flightPickup(y, i);
    y.first[i] = started === extra + 1 ? 0 : started;
  }
  y.shut[i] = extra;
}

/** Rewiring resolves the tile and the cycle once, including for a short Arm.
 * Work is a multiple of eight, up to 48 half-ticks. The lower bits tell
 * whether the pickup is a passing belt and the landing takes this side. */
export const PASSING = 1;
export const DROP = 2;
export const ARM_WORK = 56;
export const SOURCE_SHIFT = 6;

export function armSetting(y: Yard, i: number, from: number, passing: boolean, drop: boolean): number {
  return (
    (from << SOURCE_SHIFT) | (passing ? PASSING : 0) | (drop ? DROP : 0) | hopWork(hopReach(y, i), flightPickup(y, i))
  );
}

/** A change of landing, including Undo, keeps the cargo and the distance earned.
 * Even a load waiting on a blocked landing must cover any extra distance. */
export function retarget(y: Yard, i: number, r: number, to: HopReach, none: number): void {
  const h = y.holders;
  const from = hopReach(y, i);
  const pickup = flightPickup(y, i);
  if (h.out[r] !== none && to > from) {
    h.also[r] = h.out[r] ?? none;
    h.out[r] = none;
    h.work[r] = (h.work[r] ?? 0) + hopWork(from, pickup);
  }
  if (h.also[r] !== none && (h.work[r] ?? 0) >= hopWork(to, pickup)) {
    h.out[r] = h.also[r] ?? none;
    h.also[r] = none;
    h.work[r] = y.first[i] = 0;
  }
}

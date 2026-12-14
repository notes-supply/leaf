/** The spring spans one tile as built. Each extra tile costs four more ticks
 * at grade I. All three grades and their clocks work in whole half-ticks. */
import type { Item } from "../tables.ts";
import type { Yard } from "../yard.ts";

export const HOP_REACHES = [1, 2, 3] as const;
export type HopReach = (typeof HOP_REACHES)[number];
export interface Hop {
  readonly reach?: HopReach;
  /** Leave a choice alone if absent. Null clears it. */
  readonly item?: Item | null;
}

export const isHopReach = (v: unknown): v is HopReach => v === 1 || v === 2 || v === 3;

/** The spring has no side inputs. Keep its extra tiles in those bits of the ways byte. */
export const reachForHop = (extra: number | undefined): HopReach => (extra === 2 ? 3 : extra === 1 ? 2 : 1);
export const hopReach = (y: Pick<Yard, "ins">, i: number): HopReach => reachForHop(y.ins[i]);
export const hopWork = (reach: HopReach): number => 8 * (reach + 1);

/** A change of landing, including Undo, keeps the cargo and the distance earned.
 * Even a hop waiting on a blocked landing must cover any extra distance. */
export function retarget(h: Yard["holders"], r: number, from: HopReach, to: HopReach, none: number): void {
  if (h.out[r] !== none && to > from) {
    h.also[r] = h.out[r] ?? none;
    h.out[r] = none;
    h.work[r] = (h.work[r] ?? 0) + hopWork(from);
  }
  if (h.also[r] !== none && (h.work[r] ?? 0) >= hopWork(to)) {
    h.out[r] = h.also[r] ?? none;
    h.also[r] = none;
    h.work[r] = 0;
  }
}

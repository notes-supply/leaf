/** An Arm starts one tile back and drops two ahead. The shortest two spans
 * take eight ticks at grade I. Each extra tile takes four more ticks. */
import type { Item } from "../tables.ts";
import type { Entry, Yard } from "../yard.ts";

export const ARM_DISTANCES = [1, 2, 3, 4] as const;
export type ArmDistance = (typeof ARM_DISTANCES)[number];
/** Commands count the tiles skipped ahead, so a saved reach of 1 still drops two tiles away. */
export const HOP_REACHES = [0, 1, 2, 3] as const;
export type HopReach = (typeof HOP_REACHES)[number];
export interface Hop {
  readonly pickup?: ArmDistance;
  readonly reach?: HopReach;
  /** Leave a choice alone if absent. Null clears it. */
  readonly item?: Item | null;
}

export const isPickup = (v: unknown): v is ArmDistance => v === 1 || v === 2 || v === 3 || v === 4;
export const isHopReach = (v: unknown): v is HopReach => v === 0 || v === 1 || v === 2 || v === 3;

/** In the ways byte, shut counts extra tiles behind the Arm. The three
 * old ins settings keep their meaning. The spare fourth setting drops beside it. */
export const pickupForHop = (shut: number | undefined): ArmDistance => ARM_DISTANCES[shut ?? 0] ?? 1;
export const reachForHop = (ins: number | undefined): HopReach => (ins === 3 ? 0 : ins === 2 ? 3 : ins === 1 ? 2 : 1);
export const hopReach = (y: Pick<Yard, "ins">, i: number): HopReach => reachForHop(y.ins[i]);
export const hopPickup = (y: Pick<Yard, "shut">, i: number): ArmDistance => pickupForHop(y.shut[i]);
export const hopWork = (reach: HopReach, pickup: ArmDistance = 1): number => 8 * Math.max(2, reach + pickup);

/** Two bits remember the origin of a load in flight. Zero means the current
 * pickup, so its own number is free to mean 4 after a change to 1, 2 or 3. */
export function flightPickup(y: Yard, i: number): ArmDistance {
  const started = y.first[i];
  const pickup = hopPickup(y, i);
  if (!isPickup(started)) return pickup;
  return started === pickup ? 4 : started;
}

export function pickupTo(y: Yard, i: number, r: number, extra: number, none: number): void {
  if (y.holders.also[r] !== none) {
    const started = flightPickup(y, i);
    const pickup = extra + 1;
    y.first[i] = started === pickup ? 0 : started === 4 ? pickup : started;
  }
  y.shut[i] = extra;
}

/** What an older save reader must understand, even if only a plan or Undo
 * remembers this Arm. first can still name pickup 4 after both ends change. */
export function savedHop(ways: number, filtered: boolean): Entry["hop"] {
  const shut = ways & 7;
  const first = (ways >> 3) & 3;
  if (shut === 3 || ways >> 5 === 3 || first === shut + 1) return "ends";
  if (shut || first) return "pickup";
  return ways || filtered ? "set" : "plain";
}

export function laterHop(a: Entry["hop"], b: Entry["hop"]): Entry["hop"] {
  if (a === "ends" || b === "ends") return "ends";
  if (a === "pickup" || b === "pickup") return "pickup";
  if (a === "set" || b === "set") return "set";
  return a ?? b;
}

/** Rewiring resolves the tile and the cycle once, including for a short Arm.
 * Work is a multiple of eight, up to 56 half-ticks. The lower bits tell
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
  const pickup = flightPickup(y, i);
  const from = hopWork(hopReach(y, i), pickup);
  const need = hopWork(to, pickup);
  if (h.out[r] !== none && need > from) {
    h.also[r] = h.out[r] ?? none;
    h.out[r] = none;
    h.work[r] = (h.work[r] ?? 0) + from;
  }
  if (h.also[r] !== none && (h.work[r] ?? 0) >= need) {
    h.out[r] = h.also[r] ?? none;
    h.also[r] = none;
    h.work[r] = y.first[i] = 0;
  }
}

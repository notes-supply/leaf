/**
 * The yard's era, by the highest tier open (SPEC-2 section 7): Timber to tier 2, Brass in tiers 3
 * and 4, Spark in tiers 5 and 6, Star from tier 7. The depot is drawn by it, and the light of its wires.
 */
import type { Yard } from "@sequoia-leaf/factory";

/** The first tier of the Spark era: brick, copper, tarred timber and a cold cream light. */
export const SPARK = 5;

/** Whether a yard is in the Spark era or later. */
export const isSpark = (y: Yard): boolean => y.open.tier >= SPARK;

/** The first tier of the Star era: domes, rings and rounded shells in dark iron, with small lilac and teal lights. */
export const STAR = 7;

/** Whether a yard is in the Star era. */
export const isStar = (y: Yard): boolean => y.open.tier >= STAR;

/** Architectural changes within Star follow the same commissions that unlock
 * the machinery. A room belongs to the player stepping in, never to the age of
 * a throwaway test yard or a saved design. */
export function factoryHall(tier: number) {
  if (tier >= 10) return "assembly";
  if (tier >= 9) return "foundry";
  if (tier >= 8) return "launch";
  return "signal";
}
export type Hall = ReturnType<typeof factoryHall>;

export const HALL_NAMES: Record<Hall, string> = {
  signal: "Signal hall",
  launch: "Launch bay",
  foundry: "Foundry",
  assembly: "Assembly hall",
};

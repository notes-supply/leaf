/**
 * The reactor and its generators (`kinds/reactor.ts`, `kinds/generator.ts`, `heat.ts`): a reactor burns a fuel rod
 * for `rodTicks`, making `heat` a tick, and as much again for each reactor it touches that burns too, up to
 * `neighbours` of them. Heat is power only where a generator touching it takes it: each takes up to `takes` a tick
 * from the reactors it touches. A reactor holds up to `holds` heat; full, it waits with its rod, burning none of it
 * until a generator takes some, so no rod is burned for heat nobody takes. Heat is counted in units of `unit` power.
 * Each rod burned leaves a spent rod at its front; a reactor holding `spentMost` of them begins no other.
 *
 * Tier 9's research opens them (`REACTOR_RESEARCH`), once the turbines project is done.
 */
import type { ResearchInfo } from "./research.ts";

export interface ReactorInfo {
  /** Power a unit of heat is. */
  readonly unit: number;
  /** Units of heat a reactor makes a tick while it burns, alone. */
  readonly heat: number;
  /** The most reactors touching it that add their heat to its own. */
  readonly neighbours: number;
  /** Ticks a rod burns. */
  readonly rodTicks: number;
  /** Units of heat a reactor holds at most (a byte's worth, `Holders.fuel`). */
  readonly holds: number;
  /** Fuel rods it holds waiting. */
  readonly rods: number;
  /** Spent rods it holds before it begins no other. */
  readonly spentMost: number;
  /** Units of heat a generator takes a tick at most. */
  readonly takes: number;
}

export const REACTOR_INFO: ReactorInfo = {
  unit: 500,
  heat: 2,
  neighbours: 4,
  rodTicks: 1_800,
  holds: 240,
  rods: 4,
  spentMost: 2,
  // As much as a reactor makes with two burning beside it: a 2 by 2 block, each reactor with one generator on one of its
  // two outer edges and its belts on the other, is all used, 12,000.
  takes: 6,
};

/** The research that opens the reactor, its generator and the fuel rod, once the foundry's turbines are made. */
export const REACTOR_RESEARCH: readonly ResearchInfo[] = [
  {
    id: "reactor",
    tier: 9,
    name: "The reactor",
    // As the scrap smelter's research (`smelting.ts`): added since the tier, it is counted apart from its tuning.
    cost: { steelfolio: 25_000 },
    needs: ["turbines"],
    unlocks: { kinds: ["reactor", "generator"], recipes: ["rod"] },
  },
];

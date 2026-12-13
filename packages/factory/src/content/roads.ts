/**
 * The Guild Works' road upgrades, as data (`roads.ts`): what step `k` of a road costs, in Coins and in goods worth as
 * many Coins at the depot's price, and how much faster a cart goes on that road for each step (13-12, the lead).
 */
export const ROADS = {
  /** Coins step 1 of a road costs; each step after costs `rise` times the one before. */
  first: 2_000_000,
  rise: 1.25,
  /** How much faster carts go on a road for each step, compounding: 4% a step. */
  faster: 0.04,
} as const;

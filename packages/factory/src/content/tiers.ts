/** The tiers, by their number: what each is called. A tier past the last named here has no name yet. */

export interface TierInfo {
  readonly name: string;
}

export const TIERS: readonly TierInfo[] = [
  { name: "The lesson" },
  { name: "The home yard" },
  { name: "The stream" },
  { name: "The Study" },
  { name: "The gate" },
  { name: "The wire" },
  { name: "The still" },
  { name: "The signal" },
  { name: "The launch" },
  { name: "The furnace" },
  { name: "The long road" },
];

/**
 * What SPEC-2 section 8 means tiers 5 to 8 to take, in minutes from the opening to the commission
 * done, and the part of that spent building; and tiers 9 and 10, which SPEC-2 does not have, each at
 * 1.5 times the one before, as each is pitched (`content/tier9.ts`, `content/tier10.ts`). Tier 10 has
 * no commission: its time runs to its last node, the long road. The pace player's targets
 * (`pace/estimate.ts`), and how long a tier's wants are spread over (`wantedPerMinute`).
 */
export const TIER_TARGETS: Readonly<
  Record<number, { minutes: readonly [number, number]; building: readonly [number, number] }>
> = {
  5: { minutes: [2880, 4320], building: [300, 420] },
  6: { minutes: [2880, 4320], building: [360, 480] },
  7: { minutes: [4320, 5760], building: [480, 660] },
  8: { minutes: [5760, 7200], building: [600, 780] },
  9: { minutes: [8640, 10800], building: [900, 1170] },
  10: { minutes: [12960, 16200], building: [1350, 1755] },
};

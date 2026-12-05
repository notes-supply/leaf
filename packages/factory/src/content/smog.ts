/**
 * Smog (`smog.ts` runs it): what a plot clears, counted every `every` ticks, by its ground and by each
 * redwood standing on it; the most a plot holds; and the levels at which its machines lose ticks.
 * `ground` is what a new yard's ground clears (`START`) on a plot of `area` tiles, and a plot of any
 * other size clears it for its share of `area`, rounded down (`groundClears`); research raises it on
 * every plot at once (`SMOG_RESEARCH`, `Unlocks.ground`), and the yard reads it from what is open
 * (`Open.ground`).
 */
import { num, perMinute } from "@sequoia-leaf/core";

import type { ResearchInfo } from "./research.ts";

export const SMOG = { every: 100, ground: 50, area: 192, redwood: 20, most: 3000, steps: [1000, 2000, 3000] } as const;

/**
 * What each plot's ground clears at a count once each step of research is known. A step is worth a
 * little more than one redwood a plot (20 a count), and the two together about one more smoky
 * machine a plot: a grade III breaker makes 200 a minute, a powerhouse on pitch 240.
 */
const CLEAN = 75;
const CLEANER = 100;

/** What a plot clearing `n` at a count clears in a minute of 600 ticks (`MINUTE` in `planner.ts`). */
const aMinute = (n: number): number => (n * 600) / SMOG.every;
/** The sentence for the ground clearing `to` at a count, up from `was` (as `unlocks.ts` says it). */
const clears = (to: number, was: number): string =>
  `Each plot clears ${perMinute(aMinute(to), "smog")} by itself, up from ${num(aMinute(was))}.`;

/**
 * The research that makes each plot's ground clear more, put on the end of `RESEARCH`
 * (`research.ts`), since the check mixes a goal in by its place in the table. The first comes in tier
 * 6, with the still, the cracker and the powerhouse, and needs the still as that tier's research
 * does, paid in Spark and Brass folios like the dearer research of that tier; the second in tier 7,
 * in Star folios. Neither in tier 5: there it would take tier 6's opening under the smog SPEC-2 means
 * it to lose (`pace/smog.ts`).
 */
export const SMOG_RESEARCH: readonly ResearchInfo[] = [
  {
    id: "cleanground",
    tier: 6,
    name: "Clean ground",
    what: clears(CLEAN, SMOG.ground),
    cost: { spark: 20000, brass: 8000 },
    needs: ["still"],
    unlocks: { ground: CLEAN },
  },
  {
    id: "cleanerground",
    tier: 7,
    name: "Cleaner ground",
    what: clears(CLEANER, CLEAN),
    cost: { star: 30000, spark: 20000 },
    needs: ["cleanground", "starfolio"],
    unlocks: { ground: CLEANER },
  },
];

/**
 * Every species of critter, in the order the dex shows them. Three are starters. A species lives in the
 * habitats it names, fights by its own numbers with the moves of the raid figure it names (`moves`, one
 * species to a figure), and changes form at the levels its forms name. `species.test.ts` checks the table
 * holds together.
 */
import type { Species } from "./shapes.ts";

export const SPECIES: readonly Species[] = [];

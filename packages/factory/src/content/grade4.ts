/**
 * Gatherer IV and Lines VIII keep their places in `RESEARCH`. A yard keeps each
 * goal's place in the table. Both cost Star folios at tier 7. Lines VIII kept the original
 * research id `lines4` when the range of belt grades grew.
 */
import type { ResearchInfo } from "./research.ts";

export const GRADE_4_RESEARCH: readonly ResearchInfo[] = [
  {
    id: "gatherer4",
    tier: 7,
    name: "Gatherer IV",
    cost: { star: 10000 },
    needs: ["starfolio"],
    unlocks: { grades: { gatherer: 4 } },
  },
  {
    id: "lines4",
    tier: 7,
    name: "Lines VIII",
    cost: { star: 20000 },
    needs: ["starfolio", "tarlines"],
    unlocks: { grades: { belt: 8, tunnel: 8, splitter: 8, joiner: 8, sorter: 8 } },
  },
];

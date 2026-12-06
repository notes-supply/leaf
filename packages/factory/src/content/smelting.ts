/**
 * Scrap smelting (tier 9): the research that unlocks the scrap smelter and its grades, put on the very
 * end of `RESEARCH` (`research.ts`), after tier 9's, so that no goal's number moves. The smelter breaks
 * salvage into metal only (`content/mixes.ts`): of every 20, 10 copper, 6 ingots and 4 slag, where the
 * breaker gives 8 copper, 5 ingots, 3 glass, 3 slag and 1 gear. Its unlock costs a little less than
 * the second-tier blast furnaces the foundry needs, so it is a purchase of the tier and not its first;
 * its grades cost what the furnace's do.
 */
import type { ResearchInfo } from "./research.ts";

export const SMELTING_RESEARCH: readonly ResearchInfo[] = [
  {
    id: "smelting",
    tier: 9,
    name: "Scrap smelting",
    what: "Unlocks the scrap smelter: 2 by 2 tiles. Of every 20 salvage it gives 10 copper, 6 ingots and 4 slag, and no glass or gears.",
    cost: { steelfolio: 50_000 },
    needs: ["steelfolios"],
    unlocks: { kinds: ["smelter"] },
  },
  {
    id: "smelter2",
    tier: 9,
    name: "Second-tier scrap smelters",
    what: "Unlocks grade 2 scrap smelters.",
    cost: { steelfolio: 60_000 },
    needs: ["smelting"],
    unlocks: { grades: { smelter: 2 } },
  },
  {
    id: "smelter3",
    tier: 9,
    name: "Third-tier scrap smelters",
    what: "Unlocks grade 3 scrap smelters.",
    cost: { steelfolio: 150_000, star: 60_000 },
    needs: ["smelter2"],
    unlocks: { grades: { smelter: 3 } },
  },
];

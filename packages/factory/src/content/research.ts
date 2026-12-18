/**
 * Designs start at the depot. From tier 3 on, research costs folios, which Studies
 * take in; it can be studied once its tier is open and what it needs is known or done.
 */
import { designs, gearName, type Product } from "./gear/index.ts";
import { GRADE_4_RESEARCH } from "./grade4.ts";
import type { Wants } from "./items.ts";
import { LINE_RESEARCH } from "./lines.ts";
import type { Unlocks } from "./nodes.ts";
import { REACTOR_RESEARCH } from "./reactor.ts";
import { SMELTING_RESEARCH } from "./smelting.ts";
import { TIER_7_RESEARCH } from "./tier7.ts";
import { TIER_8_LATE_RESEARCH, TIER_8_RESEARCH } from "./tier8.ts";
import { TIER_9_RESEARCH } from "./tier9.ts";
import { TIER_10_RESEARCH } from "./tier10.ts";

/** How many pieces of research may be in the line: one studied, and the rest waiting. */
export const LINE = 4;

export interface ResearchInfo {
  readonly id: string;
  readonly tier: number;
  readonly name: string;
  readonly equipment?: Product;
  /** What it costs, in folios or early depot goods. */
  readonly cost: Wants;
  /** Research known, or nodes done, first. */
  readonly needs?: readonly string[];
  readonly unlocks: Unlocks;
}

/** The research before the two `retired.ts` names, gone on 2026-12-12. */
const BEFORE_RETIRED: readonly ResearchInfo[] = [
  {
    id: "oilpress",
    tier: 3,
    name: "Lamp oil",
    cost: { timber: 90 },
    unlocks: { recipes: ["oil"] },
  },
  {
    id: "workshop",
    tier: 3,
    name: "Workshop",
    cost: { timber: 225 },
    unlocks: { kinds: ["workshop"] },
  },
  {
    id: "flywheel",
    tier: 3,
    name: "Depot power 40",
    cost: { timber: 300 },
    unlocks: { depot: 40 },
  },
  {
    id: "tooling",
    tier: 3,
    name: "Machines II",
    cost: { timber: 600 },
    needs: ["workshop"],
    unlocks: { grades: { leapfrog: 2, mill: 2, bench: 2, workshop: 2 }, joining: true },
  },
  {
    id: "sorter",
    tier: 3,
    name: "Sorter",
    cost: { timber: 450 },
    unlocks: { kinds: ["sorter"] },
  },
  {
    id: "planchest",
    tier: 3,
    name: "3 blueprints",
    cost: { timber: 450 },
    unlocks: { blueprints: { count: 3, pieces: 400 } },
  },
  {
    id: "carttrack",
    tier: 3,
    name: "Cart stop",
    cost: { timber: 600 },
    unlocks: { kinds: ["stop"], stops: 1 },
  },
  {
    id: "nightshift",
    tier: 3,
    name: "12 hours away",
    cost: { timber: 600 },
    unlocks: { away: 12 },
  },
  {
    id: "upgrading",
    tier: 3,
    name: "Upgrade area",
    cost: { timber: 375 },
    needs: ["planchest"],
    unlocks: { tools: ["upgrade"] },
  },
  {
    id: "brassfolio",
    tier: 3,
    name: "Brass folio",
    cost: { timber: 1350 },
    needs: ["workshop", "oilpress"],
    unlocks: { recipes: ["brass"] },
  },
  {
    id: "tooling3",
    tier: 4,
    name: "Machines III",
    cost: { brass: 300 },
    needs: ["tooling"],
    unlocks: { grades: { leapfrog: 3, mill: 3, bench: 3, workshop: 3 } },
  },
  {
    id: "flywheel2",
    tier: 4,
    name: "Depot power 60",
    cost: { brass: 200 },
    needs: ["flywheel"],
    unlocks: { depot: 60 },
  },
  {
    id: "nightshift2",
    tier: 4,
    name: "16 hours away",
    cost: { brass: 250 },
    needs: ["nightshift"],
    unlocks: { away: 16 },
  },
  {
    id: "studydesk",
    tier: 4,
    name: "Study II",
    cost: { brass: 200 },
    unlocks: { grades: { study: 2 } },
  },
  {
    id: "waysin",
    tier: 4,
    name: "Splitter inputs",
    cost: { timber: 500, brass: 300 },
    needs: ["flags"],
    unlocks: { ins: true },
  },
  // Tier 4's long works: the goods none of them made with a lantern, studied with both folios.
  {
    id: "pipework",
    tier: 4,
    name: "Pipe",
    cost: { timber: 500, brass: 250 },
    unlocks: { recipes: ["pipe"] },
  },
  {
    id: "fireworks",
    tier: 4,
    name: "Firework",
    cost: { timber: 300, brass: 150 },
    unlocks: { recipes: ["firework"] },
  },
  {
    id: "lenses",
    tier: 4,
    name: "Spyglass",
    cost: { timber: 600, brass: 400 },
    needs: ["pipework"],
    unlocks: { recipes: ["spyglass"] },
  },
  {
    id: "clockmaking",
    tier: 4,
    name: "Clock",
    cost: { timber: 400, brass: 600 },
    needs: ["tooling3"],
    unlocks: { recipes: ["clock"] },
  },
  {
    id: "orreryplans",
    tier: 4,
    name: "Orrery",
    cost: { timber: 1500, brass: 1500 },
    needs: ["lenses", "clockmaking", "observatory"],
    unlocks: { recipes: ["orrery"] },
  },
  {
    id: "nightshift3",
    tier: 4,
    name: "24 hours away",
    cost: { timber: 2000, brass: 2000 },
    needs: ["nightshift2", "roadridge"],
    unlocks: { away: 24 },
  },
  // The most the game asks for any research: about 15 hours of a grade III line of each folio.
  {
    id: "wholeyard",
    tier: 4,
    name: "Whole-yard blueprint",
    cost: { timber: 15000, brass: 15000 },
    needs: ["shelves"],
    unlocks: { tools: ["whole"] },
  },
  // Tier 5, the wire.
  {
    id: "felling",
    tier: 5,
    name: "Felling",
    cost: { timber: 6000, brass: 4000 },
    unlocks: { felling: true },
  },
  {
    id: "deepculvert",
    tier: 5,
    name: "12-tile tunnel",
    cost: { timber: 8000, brass: 5000 },
    needs: ["longculvert"],
    unlocks: { span: 12 },
  },
  {
    id: "widemouths",
    tier: 5,
    name: "Tunnel inputs",
    cost: { timber: 6000, brass: 6000 },
    needs: ["deepculvert"],
    unlocks: { mouths: true },
  },
  {
    id: "assembler",
    tier: 5,
    name: "Assembler",
    cost: { timber: 8000, brass: 6000 },
    unlocks: { kinds: ["assembler"], grades: { assembler: 3 } },
  },
  // Reach, for building far from where you stand (`Unlocks.range`).
  {
    id: "longreach",
    tier: 3,
    name: "Build 2 plots away",
    cost: { timber: 150 },
    unlocks: { range: 2 },
  },
  {
    id: "longerreach",
    tier: 5,
    name: "Build 3 plots away",
    cost: { timber: 6000, brass: 4000 },
    needs: ["longreach"],
    unlocks: { range: 3 },
  },
  {
    id: "breaker",
    tier: 5,
    name: "Breaker",
    cost: { timber: 6000, brass: 6000 },
    unlocks: { kinds: ["breaker"] },
  },
  {
    id: "windings",
    tier: 5,
    name: "Coil",
    cost: { timber: 4000, brass: 3000 },
    unlocks: { recipes: ["coil"] },
  },
  {
    id: "bulbs",
    tier: 5,
    name: "Bulb",
    cost: { timber: 3000, brass: 4000 },
    unlocks: { recipes: ["bulb"] },
  },
  {
    id: "sparkfolio",
    tier: 5,
    name: "Spark folio",
    cost: { timber: 8000, brass: 8000 },
    needs: ["breaker", "windings", "bulbs"],
    unlocks: { recipes: ["spark"] },
  },
  {
    id: "telegraphy",
    tier: 5,
    name: "Telegraph",
    cost: { spark: 5000 },
    needs: ["sparkfolio"],
    unlocks: { recipes: ["telegraph"] },
  },
  {
    id: "lightstrings",
    tier: 5,
    name: "String of lights",
    cost: { spark: 4000 },
    needs: ["sparkfolio"],
    unlocks: { recipes: ["lights"] },
  },
  {
    id: "breaker2",
    tier: 5,
    name: "Breaker II",
    cost: { spark: 6000 },
    needs: ["sparkfolio"],
    unlocks: { grades: { breaker: 2 } },
  },
  {
    id: "breaker3",
    tier: 5,
    name: "Breaker III",
    cost: { spark: 15000, brass: 8000 },
    needs: ["breaker2"],
    unlocks: { grades: { breaker: 3 } },
  },
  {
    id: "planroom",
    tier: 5,
    name: "12 blueprints",
    cost: { spark: 12000, timber: 12000 },
    needs: ["shelves", "sparkfolio"],
    // As large as a blueprint's code may be and still be pasted in one command (`CODE_MOST`). Twelve places: a place to
    // keep a blueprint costs nobody anything (13-12; it was six, and big yards threw designs away for room).
    unlocks: { blueprints: { count: 12, pieces: 1200, w: 40, h: 30 } },
  }, // Tier 6, the still.
  {
    id: "still",
    tier: 6,
    name: "Still",
    cost: { spark: 10000 },
    unlocks: { kinds: ["still"] },
  },
  {
    id: "powerhouse",
    tier: 6,
    name: "Powerhouse",
    cost: { spark: 4000 },
    needs: ["still"],
    unlocks: { kinds: ["powerhouse"] },
  },
  {
    id: "cracker",
    tier: 6,
    name: "Cracker",
    cost: { spark: 8000 },
    needs: ["still"],
    unlocks: { kinds: ["cracker"] },
  },
  {
    id: "tarring",
    tier: 6,
    name: "Tarmac",
    cost: { spark: 4000 },
    needs: ["still"],
    unlocks: { recipes: ["tarmac"] },
  },
  {
    id: "sleepers",
    tier: 6,
    name: "Sleeper",
    cost: { spark: 4000 },
    needs: ["still"],
    unlocks: { recipes: ["sleeper"] },
  },
  {
    id: "varnishing",
    tier: 6,
    name: "Varnish",
    cost: { spark: 5000 },
    needs: ["still"],
    unlocks: { recipes: ["varnish"] },
  },
  {
    id: "still2",
    tier: 6,
    name: "Still and Cracker II",
    cost: { spark: 20000 },
    needs: ["cracker"],
    unlocks: { grades: { still: 2, cracker: 2 } },
  },
  {
    id: "still3",
    tier: 6,
    name: "Still and Cracker III",
    cost: { spark: 50000, brass: 20000 },
    needs: ["still2"],
    unlocks: { grades: { still: 3, cracker: 3 } },
  },
  {
    id: "deeperculvert",
    tier: 6,
    name: "20-tile tunnel",
    cost: { spark: 20000 },
    needs: ["deepculvert"],
    unlocks: { span: 20 },
  },
  // Tier 7, the signal (`tier7.ts`).
  ...TIER_7_RESEARCH,
  ...TIER_8_RESEARCH,
  // Grade 4 for gatherers and lines (`grade4.ts`), tier 7's, after tier 8's.
  ...GRADE_4_RESEARCH,
  // Per-tier line grades (`lines.ts`).
  ...LINE_RESEARCH,
  // Tier 8's late research (`tier8.ts`), after the rest so that no goal's number moves.
  ...TIER_8_LATE_RESEARCH,
];
/** Where the two `retired.ts` names stood: the check mixes in the research after them by the number it had then (`check.ts`). */
export const RETIRED_AT = BEFORE_RETIRED.length;

export const RESEARCH: readonly ResearchInfo[] = [
  ...BEFORE_RETIRED,
  // Tier 9, the furnace (`tier9.ts`), after every piece of research there was, for the same reason.
  ...TIER_9_RESEARCH,
  // Tier 9's scrap smelting (`smelting.ts`), after that for the same reason.
  ...SMELTING_RESEARCH,
  // Tier 10, the long road (`tier10.ts`), after those for the same reason.
  ...TIER_10_RESEARCH,
  // Tier 8's plan archive, last for the same reason; priced as the launch pad's Star folios.
  {
    id: "planarchive",
    tier: 8,
    name: "16 blueprints",
    cost: { star: 60000 },
    needs: ["planroom"],
    // A step past the plan room's twelve (13-12).
    unlocks: { blueprints: { count: 16, pieces: 1200, w: 40, h: 30 } },
  },
  // Tier 7's overclocking, last for the same reason: priced at the median of tier 7's research, in Star folios.
  {
    id: "overclocking",
    tier: 7,
    name: "Overclocking",
    cost: { star: 25000 },
    needs: ["starfolio"],
    unlocks: { overclock: true, slots: 12 },
  },
  // The reactor (`reactor.ts`), last for the same reason.
  ...REACTOR_RESEARCH,
  ...designs.map(({ id: equipment, name, study: { tier, cost, needs } }) => {
    const id = gearName(equipment);
    return { id, name, tier, cost, needs, unlocks: { recipes: [id] }, equipment };
  }),
];

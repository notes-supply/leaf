/**
 * Research: from tier 3 on, unlocks are studied. A piece of research costs folios, which Studies
 * take in; it can be studied once its tier is open and what it needs is known or done.
 */
import { GRADE_4_RESEARCH } from "./grade4.ts";
import type { Wants } from "./items.ts";
import { LINE_RESEARCH } from "./lines.ts";
import type { Unlocks } from "./nodes.ts";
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
  readonly what: string;
  /** What it costs, in folios. */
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
    name: "The oil press",
    what: "A mill makes lamp oil from resin.",
    cost: { timber: 90 },
    unlocks: { recipes: ["oil"] },
  },
  {
    id: "workshop",
    tier: 3,
    name: "The workshop",
    what: "Unlocks the workshop, which makes one item from three.",
    cost: { timber: 225 },
    unlocks: { kinds: ["workshop"] },
  },
  {
    id: "flywheel",
    tier: 3,
    name: "A bigger flywheel",
    what: "The depot makes 40 power, up from 20.",
    cost: { timber: 300 },
    unlocks: { depot: 40 },
  },
  {
    id: "tooling",
    tier: 3,
    name: "Second-tier machines",
    what: "Unlocks grade 2 mills, benches and workshops.",
    cost: { timber: 600 },
    needs: ["workshop"],
    unlocks: { grades: { mill: 2, bench: 2, workshop: 2 } },
  },
  {
    id: "sorter",
    tier: 3,
    name: "The sorter",
    what: "Unlocks the sorter, which sends one item to its left or right and the rest straight on.",
    cost: { timber: 450 },
    unlocks: { kinds: ["sorter"] },
  },
  {
    id: "planchest",
    tier: 3,
    name: "A plan chest",
    what: "Keep 3 blueprints of up to 400 pieces each.",
    cost: { timber: 450 },
    unlocks: { blueprints: { count: 3, pieces: 400 } },
  },
  {
    id: "carttrack",
    tier: 3,
    name: "The cart track",
    what: "Unlocks 1 cart stop.",
    cost: { timber: 600 },
    unlocks: { kinds: ["stop"], stops: 1 },
  },
  {
    id: "nightshift",
    tier: 3,
    name: "A night shift",
    what: "The yard runs for 12 hours after you leave, up from 8.",
    cost: { timber: 600 },
    unlocks: { away: 12 },
  },
  {
    id: "upgrading",
    tier: 3,
    name: "Upgrading an area",
    what: "Select can raise every piece in an area to the highest grade unlocked.",
    cost: { timber: 375 },
    needs: ["planchest"],
    unlocks: { tools: ["upgrade"] },
  },
  {
    id: "brassfolio",
    tier: 3,
    name: "The Brass folio",
    what: "A workshop makes Brass folios from 1 gear, 1 lantern and 1 ingot.",
    cost: { timber: 1350 },
    needs: ["workshop", "oilpress"],
    unlocks: { recipes: ["brass"] },
  },
  {
    id: "tooling3",
    tier: 4,
    name: "Third-tier machines",
    what: "Unlocks grade 3 mills, benches and workshops.",
    cost: { brass: 300 },
    needs: ["tooling"],
    unlocks: { grades: { mill: 3, bench: 3, workshop: 3 } },
  },
  {
    id: "flywheel2",
    tier: 4,
    name: "A heavier flywheel",
    what: "The depot makes 60 power, up from 40.",
    cost: { brass: 200 },
    needs: ["flywheel"],
    unlocks: { depot: 60 },
  },
  {
    id: "nightshift2",
    tier: 4,
    name: "A second night shift",
    what: "The yard runs for 16 hours after you leave, up from 12.",
    cost: { brass: 250 },
    needs: ["nightshift"],
    unlocks: { away: 16 },
  },
  {
    id: "studydesk",
    tier: 4,
    name: "A second desk",
    what: "Unlocks grade 2 Studies.",
    cost: { brass: 200 },
    unlocks: { grades: { study: 2 } },
  },
  {
    id: "waysin",
    tier: 4,
    name: "Ways in",
    what: "A splitter's ahead, left or right can be set to In on its card. It takes items in there as well as from behind, in turn, and sends them out of its open ways.",
    cost: { timber: 500, brass: 300 },
    needs: ["flags"],
    unlocks: { ins: true },
  },
  // Tier 4's long works: the goods none of them made with a lantern, studied with both folios.
  {
    id: "pipework",
    tier: 4,
    name: "Pipework",
    what: "A bench makes a pipe from 2 ingots and 1 lamp oil.",
    cost: { timber: 500, brass: 250 },
    unlocks: { recipes: ["pipe"] },
  },
  {
    id: "fireworks",
    tier: 4,
    name: "Fireworks",
    what: "A bench makes a firework from 1 pot and 1 lamp oil.",
    cost: { timber: 300, brass: 150 },
    unlocks: { recipes: ["firework"] },
  },
  {
    id: "lenses",
    tier: 4,
    name: "Ground lenses",
    what: "A bench makes a spyglass from 1 pipe and 2 glass.",
    cost: { timber: 600, brass: 400 },
    needs: ["pipework"],
    unlocks: { recipes: ["spyglass"] },
  },
  {
    id: "clockmaking",
    tier: 4,
    name: "Clockmaking",
    what: "A workshop makes a clock from 2 gears, 1 frame and 1 glass.",
    cost: { timber: 400, brass: 600 },
    needs: ["tooling3"],
    unlocks: { recipes: ["clock"] },
  },
  {
    id: "orreryplans",
    tier: 4,
    name: "The orrery",
    what: "A workshop makes an orrery from 2 clocks, 1 spyglass and 1 Brass folio.",
    cost: { timber: 1500, brass: 1500 },
    needs: ["lenses", "clockmaking", "observatory"],
    unlocks: { recipes: ["orrery"] },
  },
  {
    id: "nightshift3",
    tier: 4,
    name: "A third night shift",
    what: "The yard runs for 24 hours after you leave, up from 20.",
    cost: { timber: 2000, brass: 2000 },
    needs: ["nightshift2", "roadridge"],
    unlocks: { away: 24 },
  },
  // The most the game asks for any research: about 15 hours of a grade III line of each folio.
  {
    id: "wholeyard",
    tier: 4,
    name: "A plan of the whole yard",
    what: "Select can save the whole yard as a blueprint, and put it back where it was.",
    cost: { timber: 15000, brass: 15000 },
    needs: ["shelves"],
    unlocks: { tools: ["whole"] },
  },
  // Tier 5, the wire.
  {
    id: "felling",
    tier: 5,
    name: "Felling",
    what: "Redwoods on your land can be felled. The first costs 1,000 Coins. Each one after costs 50% more than the last, rounded down to a whole 100.",
    cost: { timber: 6000, brass: 4000 },
    unlocks: { felling: true },
  },
  {
    id: "deepculvert",
    tier: 5,
    name: "A deep culvert",
    what: "A tunnel passes under up to 12 tiles, up from 5. Each tile beyond 5 adds 2 Coins to its price at grade 1, 4 at grade 2 and 8 at grade 3.",
    cost: { timber: 8000, brass: 5000 },
    needs: ["longculvert"],
    unlocks: { span: 12 },
  },
  {
    id: "widemouths",
    tier: 5,
    name: "Wide mouths",
    what: "A tunnel's entrance takes items from behind and both sides (and from its front once opened on its card). Its exit can be turned ahead, left or right and takes items from its other two sides in turn with the tunnel; any input side on either end can be shut or opened on its card.",
    cost: { timber: 6000, brass: 6000 },
    needs: ["deepculvert"],
    unlocks: { mouths: true },
  },
  {
    id: "assembler",
    tier: 5,
    name: "The assembler",
    what: "Unlocks the assembler: 3 by 3 tiles. It makes anything a bench or a workshop makes, as fast as 9 of them.",
    cost: { timber: 8000, brass: 6000 },
    unlocks: { kinds: ["assembler"], grades: { assembler: 3 } },
  },
  // Reach, for building far from where you stand (`Unlocks.range`).
  {
    id: "longreach",
    tier: 3,
    name: "Long reach",
    what: "You can build up to 2 plots away from the plot you stand on, up from 1.",
    cost: { timber: 150 },
    unlocks: { range: 2 },
  },
  {
    id: "longerreach",
    tier: 5,
    name: "Longer reach",
    what: "You can build up to 3 plots away from the plot you stand on, up from 2.",
    cost: { timber: 6000, brass: 4000 },
    needs: ["longreach"],
    unlocks: { range: 3 },
  },
  {
    id: "breaker",
    tier: 5,
    name: "The breaker",
    what: "Unlocks the breaker: 2 by 2 tiles. It breaks salvage into copper, ingots, glass, slag and gears: 8, 5, 3, 3 and 1 of every 20, mixed on one belt. The depot does not take slag.",
    cost: { timber: 6000, brass: 6000 },
    unlocks: { kinds: ["breaker"] },
  },
  {
    id: "windings",
    tier: 5,
    name: "Winding",
    what: "A bench makes a coil from 2 wire and 1 ingot.",
    cost: { timber: 4000, brass: 3000 },
    unlocks: { recipes: ["coil"] },
  },
  {
    id: "bulbs",
    tier: 5,
    name: "The bulb",
    what: "A bench makes a bulb from 1 wire and 1 glass.",
    cost: { timber: 3000, brass: 4000 },
    unlocks: { recipes: ["bulb"] },
  },
  {
    id: "sparkfolio",
    tier: 5,
    name: "The Spark folio",
    what: "A workshop makes Spark folios from 1 coil, 1 bulb and 1 gear.",
    cost: { timber: 8000, brass: 8000 },
    needs: ["breaker", "windings", "bulbs"],
    unlocks: { recipes: ["spark"] },
  },
  {
    id: "telegraphy",
    tier: 5,
    name: "The telegraph",
    what: "A workshop makes a telegraph from 2 coils, 1 bulb and 1 frame.",
    cost: { spark: 5000 },
    needs: ["sparkfolio"],
    unlocks: { recipes: ["telegraph"] },
  },
  {
    id: "lightstrings",
    tier: 5,
    name: "Strings of lights",
    what: "A workshop makes a string of lights from 2 bulbs, 1 wire and 1 banner pole.",
    cost: { spark: 4000 },
    needs: ["sparkfolio"],
    unlocks: { recipes: ["lights"] },
  },
  {
    id: "breaker2",
    tier: 5,
    name: "Second-tier breakers",
    what: "Unlocks grade 2 breakers.",
    cost: { spark: 6000 },
    needs: ["sparkfolio"],
    unlocks: { grades: { breaker: 2 } },
  },
  {
    id: "breaker3",
    tier: 5,
    name: "Third-tier breakers",
    what: "Unlocks grade 3 breakers.",
    cost: { spark: 15000, brass: 8000 },
    needs: ["breaker2"],
    unlocks: { grades: { breaker: 3 } },
  },
  {
    id: "planroom",
    tier: 5,
    name: "A plan room",
    what: "Keep 6 blueprints of up to 1,200 pieces each, in a box of up to 40 tiles by 30.",
    cost: { spark: 12000, timber: 12000 },
    needs: ["shelves", "sparkfolio"],
    // As large as a blueprint's code may be and still be pasted in one command (`CODE_MOST`).
    unlocks: { blueprints: { count: 6, pieces: 1200, w: 40, h: 30 } },
  }, // Tier 6, the still.
  {
    id: "still",
    tier: 6,
    name: "The still",
    what: "Unlocks the still: 3 by 3 tiles. From every 6 tar it makes 3 pitch, 2 creosote and 1 spirit, each out of its own part of its front. The depot takes none of them.",
    cost: { spark: 10000 },
    unlocks: { kinds: ["still"] },
  },
  {
    id: "powerhouse",
    tier: 6,
    name: "The powerhouse",
    what: "Unlocks the powerhouse: 2 by 2 tiles. It makes 300 power while it burns pitch, creosote or spirit.",
    cost: { spark: 4000 },
    needs: ["still"],
    unlocks: { kinds: ["powerhouse"] },
  },
  {
    id: "cracker",
    tier: 6,
    name: "The cracker",
    what: "Unlocks the cracker: 2 by 2 tiles. It makes 1 creosote from 2 pitch, or 1 spirit from 2 creosote.",
    cost: { spark: 8000 },
    needs: ["still"],
    unlocks: { kinds: ["cracker"] },
  },
  {
    id: "tarring",
    tier: 6,
    name: "Tarmac",
    what: "A bench makes tarmac from 1 gravel and 1 pitch.",
    cost: { spark: 4000 },
    needs: ["still"],
    unlocks: { recipes: ["tarmac"] },
  },
  {
    id: "sleepers",
    tier: 6,
    name: "Sleepers",
    what: "A bench makes a sleeper from 2 planks and 1 creosote.",
    cost: { spark: 4000 },
    needs: ["still"],
    unlocks: { recipes: ["sleeper"] },
  },
  {
    id: "varnishing",
    tier: 6,
    name: "Varnish",
    what: "A bench makes varnish from 1 spirit and 1 lamp oil.",
    cost: { spark: 5000 },
    needs: ["still"],
    unlocks: { recipes: ["varnish"] },
  },
  {
    id: "still2",
    tier: 6,
    name: "Second-tier stills and crackers",
    what: "Unlocks grade 2 stills and crackers.",
    cost: { spark: 20000 },
    needs: ["cracker"],
    unlocks: { grades: { still: 2, cracker: 2 } },
  },
  {
    id: "still3",
    tier: 6,
    name: "Third-tier stills and crackers",
    what: "Unlocks grade 3 stills and crackers.",
    cost: { spark: 50000, brass: 20000 },
    needs: ["still2"],
    unlocks: { grades: { still: 3, cracker: 3 } },
  },
  {
    id: "deeperculvert",
    tier: 6,
    name: "A deeper culvert",
    what: "A tunnel passes under up to 20 tiles, up from 12.",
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
    name: "A plan archive",
    what: "Keep 12 blueprints of up to 1,200 pieces each, in a box of up to 40 tiles by 30.",
    cost: { star: 60000 },
    needs: ["planroom"],
    unlocks: { blueprints: { count: 12, pieces: 1200, w: 40, h: 30 } },
  },
];

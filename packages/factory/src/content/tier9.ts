/**
 * Tier 9, the furnace: its nodes, put on the very end of `NODES` (`nodes.ts`), and its research, on
 * the very end of `RESEARCH` (`research.ts`), each in this order, after every goal there was, so that
 * no goal's number moves (a yard's check mixes a goal in by its number: `goalWord` in `check.ts`).
 *
 * A yard past its first launch is at tier 9. Coal lies in the fourth ring's ground; an air works makes
 * oxygen from power alone; a blast furnace makes steel of ingots, coal and oxygen, with a slag beside
 * each, and anneals copper with coal. Eight lessons teach each new thing in turn, as tier 0's do: each
 * wants a little of one thing and unlocks the next. They are projects, as every lesson-like node from
 * tier 1 on is (a node of the kind `lesson` comes into hand by itself and cannot be taken, so one would
 * wait behind whatever a yard past its launch has in hand). The commission, the foundry, wants girders,
 * turbines and Steel folios, and the research a yard making them that fast needs first: second-tier
 * air works and blast furnaces, and the heavier main the depot powers them by. The long works want
 * them by the ten thousand.
 *
 * The research is paid in Steel folios, the dearest with Star folios too: the furnace's and the air
 * works' second and third grades, and one step each of three numbers earlier tiers raised, the depot's
 * power, the board's hooks and a crate's size. A tier 10 has no goals yet: a yard that finishes the
 * foundry is at tier 10, and the tables read a tier past their end as their last.
 */
import type { NodeInfo } from "./nodes.ts";
import type { ResearchInfo } from "./research.ts";

export const TIER_9: readonly NodeInfo[] = [
  {
    id: "coal",
    tier: 9,
    kind: "project",
    title: "Black rock",
    from: "Greg",
    say: "Greg found a black rock that burns. Greg would like a bucket of it, to be sure.",
    want: { coal: 600 },
    pay: 100_000,
    unlocks: { kinds: ["airworks"] },
  },
  {
    id: "air",
    tier: 9,
    kind: "project",
    title: "A lot of air",
    from: "Pipwick",
    say: "Pipwick has heard that a fire burns hotter with more air in it. Pipwick would like a lot of air. Pipwick will not say what for.",
    want: { oxygen: 1500 },
    pay: 250_000,
    unlocks: { kinds: ["furnace"] },
    needs: ["coal"],
  },
  {
    id: "steel",
    tier: 9,
    kind: "project",
    title: "Something harder",
    from: "The gnomes",
    say: "The gnomes have hit their anvil with every hammer they own. They would like something harder to hit.",
    want: { steel: 1500 },
    pay: 150_000,
    unlocks: { recipes: ["annealed"] },
    needs: ["air"],
  },
  {
    id: "annealing",
    tier: 9,
    kind: "project",
    title: "Soft copper",
    from: "Tindra",
    say: "Tindra bends copper into rings for her stall. It keeps cracking. She has heard that heat makes it soft.",
    want: { annealed: 1500 },
    pay: 150_000,
    unlocks: { recipes: ["girder"] },
    needs: ["steel"],
  },
  {
    id: "girders",
    tier: 9,
    kind: "project",
    title: "A gate that stays shut",
    from: "The gate",
    say: "The gate has been mended with planks for years. The lookouts would like it mended with something that stays mended.",
    want: { girder: 1500 },
    pay: 200_000,
    unlocks: { recipes: ["cable"] },
    needs: ["annealing"],
  },
  {
    id: "cables",
    tier: 9,
    kind: "project",
    title: "A thicker line",
    from: "The raid parties",
    say: "The wire to the far camp snaps in every storm. The raid parties would like a thicker one.",
    want: { cable: 1500 },
    pay: 200_000,
    unlocks: { recipes: ["turbine"] },
    needs: ["girders"],
  },
  {
    id: "turbines",
    tier: 9,
    kind: "project",
    title: "Something to watch",
    from: "The gnomes",
    say: "The gnomes watched a turbine spin and forgot their tea. They would like one each, to watch.",
    want: { turbine: 1000 },
    pay: 250_000,
    unlocks: { recipes: ["steelfolio"] },
    needs: ["cables"],
  },
  {
    id: "steelfolios",
    tier: 9,
    kind: "project",
    title: "A sturdier folio",
    from: "The scholars",
    say: "The scholars have filled every Star folio. They would like something sturdier to write in.",
    want: { steelfolio: 1000 },
    pay: 300_000,
    unlocks: { stops: 8 },
    needs: ["turbines"],
  },
  {
    id: "foundry",
    tier: 9,
    kind: "commission",
    title: "The foundry",
    from: "The guild",
    say: "The guild has made everything by hand since the first gate. It would like a foundry, and the steel to build it.",
    want: { girder: 6000, turbine: 3000, steelfolio: 3000 },
    pay: 500_000,
    unlocks: { ground: 130 },
    needs: ["steelfolios", "furnace2", "airworks2", "mains"],
  },
  {
    id: "bridge",
    tier: 9,
    kind: "project",
    title: "A bridge to the far camp",
    from: "The raid parties",
    say: "The raid parties wade the river on the way to the far camp. They would like to stop wading.",
    want: { girder: 72_000, cable: 54_000 },
    pay: 2_000_000,
    unlocks: { stops: 9 },
    needs: ["cables"],
  },
  {
    id: "townpower",
    tier: 9,
    kind: "project",
    title: "Power for the town",
    from: "Cinfy",
    say: "The town's lamps run on the Works' wire. Cinfy pays for every hour of it. Cinfy would like the town to make its own.",
    want: { turbine: 45_000, cable: 54_000 },
    pay: 3_500_000,
    unlocks: { depot: 1_000 },
    needs: ["turbines"],
  },
  {
    id: "tower",
    tier: 9,
    kind: "project",
    title: "A tower of steel",
    from: "The guild",
    say: "The guild would like to see the far camp from the town. It would like a tower, taller than the redwoods.",
    want: { girder: 72_000, turbine: 45_000, steelfolio: 45_000 },
    pay: 9_000_000,
    unlocks: { away: 60 },
    needs: ["bridge", "townpower"],
  },
];

export const TIER_9_RESEARCH: readonly ResearchInfo[] = [
  {
    id: "airworks2",
    tier: 9,
    name: "Second-tier air works",
    what: "Unlocks grade 2 air works.",
    cost: { steelfolio: 20_000 },
    needs: ["steelfolios"],
    unlocks: { grades: { airworks: 2 } },
  },
  {
    id: "airworks3",
    tier: 9,
    name: "Third-tier air works",
    what: "Unlocks grade 3 air works.",
    cost: { steelfolio: 50_000, star: 20_000 },
    needs: ["airworks2"],
    unlocks: { grades: { airworks: 3 } },
  },
  {
    id: "furnace2",
    tier: 9,
    name: "Second-tier blast furnaces",
    what: "Unlocks grade 2 blast furnaces.",
    cost: { steelfolio: 30_000 },
    needs: ["steelfolios"],
    unlocks: { grades: { furnace: 2 } },
  },
  {
    id: "furnace3",
    tier: 9,
    name: "Third-tier blast furnaces",
    what: "Unlocks grade 3 blast furnaces.",
    cost: { steelfolio: 75_000, star: 30_000 },
    needs: ["furnace2"],
    unlocks: { grades: { furnace: 3 } },
  },
  {
    id: "mains",
    tier: 9,
    name: "A heavier main",
    what: "The depot makes 750 power, up from 500.",
    cost: { steelfolio: 62_500 },
    needs: ["steelfolios"],
    unlocks: { depot: 750 },
  },
  {
    id: "morehooks",
    tier: 9,
    name: "One more hook",
    what: "The board holds 9 orders, up from 8.",
    cost: { steelfolio: 45_000, star: 15_000 },
    needs: ["steelfolios"],
    unlocks: { hooks: 9 },
  },
  {
    id: "steelcrates",
    tier: 9,
    name: "Steel crates",
    what: "A crate holds 4,096 items, up from 2,048.",
    cost: { steelfolio: 60_000 },
    needs: ["steelfolios"],
    unlocks: { crate: 4096 },
  },
];

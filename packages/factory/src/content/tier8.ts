/**
 * Tier 8, the launch: its research, put on the end of `RESEARCH` (`research.ts`), and its nodes, put on
 * the end of `NODES` (`nodes.ts`), each in this order. A charged cell does not keep: every minute
 * every one in the yard loses a bar (`charge.ts`), and a launch pad launches only at a moment when it
 * holds all of its rocket's cells charged (`rockets.ts`). The gnomes' hats want plain cells, which keep;
 * Pipwick's test rocket wants 100 charged at once, and the commission a rocket, 1,000. The long works
 * want rockets by the dozen. The last, the sky road, wants 18: as much work as the 8 heavy rockets it
 * first asked for, which no pad launches yet (they are kept for tier 10).
 */
import type { NodeInfo } from "./nodes.ts";
import type { ResearchInfo } from "./research.ts";

export const TIER_8_RESEARCH: readonly ResearchInfo[] = [
  {
    id: "cells",
    tier: 8,
    name: "Cell",
    cost: { star: 20000 },
    needs: ["windings"],
    unlocks: { recipes: ["cell"] },
  },
  {
    id: "charging",
    tier: 8,
    name: "Charger",
    cost: { star: 30000 },
    needs: ["cells"],
    unlocks: { kinds: ["charger"] },
  },
  {
    id: "hulls",
    tier: 8,
    name: "Hull section",
    cost: { star: 20000 },
    unlocks: { recipes: ["hull"] },
  },
  {
    id: "rocketfuel",
    tier: 8,
    name: "Rocket fuel",
    cost: { star: 20000 },
    needs: ["cracker"],
    unlocks: { recipes: ["fuel"] },
  },
  {
    id: "launchpad",
    tier: 8,
    name: "Launch pad",
    cost: { star: 60000, spark: 40000 },
    needs: ["charging", "hulls", "rocketfuel"],
    unlocks: { kinds: ["launchpad"] },
  },
  {
    id: "charger2",
    tier: 8,
    name: "Charger II",
    cost: { star: 40000 },
    needs: ["charging"],
    unlocks: { grades: { charger: 2 } },
  },
  {
    id: "charger3",
    tier: 8,
    name: "Charger III",
    cost: { star: 100000 },
    needs: ["charger2"],
    unlocks: { grades: { charger: 3 } },
  },
];

/**
 * Tier 8's late research, put on the very end of `RESEARCH`, after every other table there, so that no
 * goal's number moves (a yard's check mixes research in by its number). The order clerk lets the page
 * hand filled side orders over by itself (`Unlocks.autohand`). It saves presses, so it costs no more than
 * tier 8's cheapest research, 20,000 Star folios (14-12, the lead): members drowning in presses get it
 * first. It cost 200,000 before; what a yard paid above that came back once (`CLERK_WAS`, the server's refund).
 */
export const CLERK_WAS = { star: 200000 } as const;
export const TIER_8_LATE_RESEARCH: readonly ResearchInfo[] = [
  {
    id: "clerk",
    tier: 8,
    name: "Order clerk",
    cost: { star: 20000 },
    unlocks: { autohand: true },
  },
];

export const TIER_8: readonly NodeInfo[] = [
  {
    id: "warmhats",
    tier: 8,
    kind: "project",
    title: "Cells for 7 cart stops",
    from: "The gnomes",
    say: "The gnomes have heard that a cell can be made warm. They would like one each, for their hats, and will see to the warming.",
    want: { cell: 3000 },
    pay: 100000,
    unlocks: { stops: 7 },
    needs: ["cells"],
  },
  {
    id: "testfiring",
    tier: 8,
    kind: "project",
    title: "Test rocket · 8-tile pylons",
    from: "Pipwick",
    say: "Pipwick wants to see the fuel burn before anything sits on it. From further away than last time.",
    want: { testrocket: 1 },
    pay: 150000,
    unlocks: { reach: 180 },
    needs: ["launchpad"],
  },
  {
    id: "launch",
    tier: 8,
    kind: "commission",
    title: "First rocket",
    from: "The guild",
    say: "The dish heard something further off than the far camp. The guild has always answered with a beacon.",
    want: { rocket: 1 },
    pay: 250000,
    unlocks: { kinds: ["factory3"], crate: 3072 },
    needs: ["launchpad", "testfiring"],
    gift: { id: "sky-beacon", line: "A light from the Works crosses the town's sky." },
  },
  {
    id: "moonlumps",
    tier: 8,
    kind: "project",
    title: "Rockets for 24 blueprints",
    from: "Greg",
    say: "Greg has heard there are shiny lumps on the moon. Greg has packed.",
    want: { rocket: 5 },
    pay: 500000,
    // A step past the plan archive's sixteen (13-12).
    unlocks: { blueprints: { count: 24, pieces: 1200, w: 40, h: 30 } },
    gift: { id: "moon-lump", line: "A shiny lump from the moon sits on Greg's shelf." },
  },
  {
    id: "towncells",
    tier: 8,
    kind: "project",
    title: "Cells for 500 power",
    from: "Cinfy",
    say: "The town's lights run on the Works' wire. Cinfy would like a year of cells in the vault, where Cinfy can count them.",
    want: { cell: 60000, coil: 40000 },
    pay: 1000000,
    unlocks: { depot: 500 },
  },
  {
    id: "threelights",
    tier: 8,
    kind: "project",
    title: "Rockets for 12 more slots",
    from: "The raid parties",
    say: "One light crosses the sky and the raid parties keep missing it. They would like more lights, closer together.",
    want: { rocket: 15 },
    pay: 2000000,
    unlocks: { slots: 12 },
    needs: ["moonlumps"],
  },
  {
    id: "skyroad",
    tier: 8,
    kind: "project",
    title: "Rockets for 54 hours away",
    from: "The guild",
    say: "The beacon road went to the far camp. This one goes on.",
    want: { rocket: 18, dish: 10000 },
    pay: 6000000,
    unlocks: { away: 54 },
    needs: ["threelights"],
    gift: { id: "sky-road", line: "A road of lights from the Works crosses the town's sky." },
  },
];

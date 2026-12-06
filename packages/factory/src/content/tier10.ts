/**
 * Tier 10, the long road: its nodes, put on the very end of `NODES` (`nodes.ts`), and its research, on
 * the very end of `RESEARCH` (`research.ts`), each in this order, after every goal there was, so that
 * no goal's number moves (a yard's check mixes a goal in by its number: `goalWord` in `check.ts`).
 *
 * A yard past the foundry is at tier 10, the last: it has no commission, since there is no tier 11. A
 * bench bolts a girder to a hull section to make a steel hull; the four rockets a pad may not be set
 * to before take steel hulls (`rockets.ts`), and a piece of research lets a pad be set to each. Every
 * launch is counted by its kinds, and once the scholars keep a log of them, launches are spent on
 * endless research: five tracks, each fed by one kind of launch (`tracks.ts`).
 *
 * The nodes are projects in a chain, as every lesson-like node from tier 1 on is (a node of the kind
 * `lesson` comes into hand by itself and cannot be taken): girders and hull sections, which unlock the
 * steel hull; steel hulls; one more launch, which opens endless research; a heavy rocket; and the long
 * road, eight of them, The sky road's first ask. The research is paid in Steel folios, the dearest two
 * with Star folios too.
 */
import type { NodeInfo } from "./nodes.ts";
import type { ResearchInfo } from "./research.ts";

export const TIER_10: readonly NodeInfo[] = [
  {
    id: "hullplates",
    tier: 10,
    kind: "project",
    title: "Bolted on",
    from: "Pipwick",
    say: "Pipwick's rockets keep coming down in pieces. Pipwick would like to bolt a girder to every hull section and see what happens.",
    want: { hull: 1000, girder: 1000 },
    pay: 300_000,
    unlocks: { recipes: ["steelhull"] },
  },
  {
    id: "hardhulls",
    tier: 10,
    kind: "project",
    title: "Hulls that hold",
    from: "The gnomes",
    say: "The gnomes dropped a steel hull off the roof to test it. The hull is fine. The roof is not. They would like more hulls.",
    want: { steelhull: 1000 },
    pay: 400_000,
    unlocks: {},
    needs: ["hullplates"],
  },
  {
    id: "launchlog",
    tier: 10,
    kind: "project",
    title: "A log of every launch",
    from: "The scholars",
    say: "The scholars want to write down every rocket that goes up and what it carried. They would like one more launch to start the log.",
    want: { rocket: 1 },
    pay: 600_000,
    unlocks: { tracks: true },
    needs: ["hardhulls"],
  },
  {
    id: "firstheavy",
    tier: 10,
    kind: "project",
    title: "Something heavier",
    from: "The guild",
    say: "The guild has watched rockets go up all year. It would like to see one go up that is hard to lift.",
    want: { heavyrocket: 1 },
    pay: 1_500_000,
    unlocks: {},
    needs: ["launchlog", "heavypad"],
  },
  {
    id: "longroad",
    tier: 10,
    kind: "project",
    title: "The long road",
    from: "The guild",
    say: "The guild would like a road to the far stars. It will take eight heavy rockets to lay it.",
    want: { heavyrocket: 8 },
    pay: 15_000_000,
    unlocks: {},
    needs: ["firstheavy"],
  },
];

export const TIER_10_RESEARCH: readonly ResearchInfo[] = [
  {
    id: "wirepad",
    tier: 10,
    name: "Telegraph rockets",
    what: "A launch pad can be set to the telegraph rocket. Its launches feed Flywheel.",
    cost: { steelfolio: 240_000 },
    needs: ["hardhulls"],
    unlocks: { rockets: ["wire"] },
  },
  {
    id: "roadpad",
    tier: 10,
    name: "Road rockets",
    what: "A launch pad can be set to the road rocket. Its launches feed Sidings.",
    cost: { steelfolio: 240_000 },
    needs: ["hardhulls"],
    unlocks: { rockets: ["road"] },
  },
  {
    id: "dishpad",
    tier: 10,
    name: "Dish rockets",
    what: "A launch pad can be set to the dish rocket. Its launches feed Nights.",
    cost: { steelfolio: 210_000, star: 70_000 },
    needs: ["hardhulls"],
    unlocks: { rockets: ["dish"] },
  },
  {
    id: "heavypad",
    tier: 10,
    name: "The heavy rocket",
    what: "A launch pad can be set to the heavy rocket. Its launches feed Roots.",
    cost: { steelfolio: 340_000, star: 120_000 },
    needs: ["hardhulls"],
    unlocks: { rockets: ["heavy"] },
  },
];

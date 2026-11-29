/**
 * Per-tier line grades (grades 1 to 9 across tiers 0 to 8), appended to `NODES` and `RESEARCH` so
 * existing node numbers in `NODES` stay stable (saves store goal ids, not goal numbers). Existing
 * milestones (`wax`, `brassfittings`, `lines4`) carry tiers 2, 4 and 7; this supplies tiers 1, 3,
 * 5, 6 and 8.
 */
import { perMinute } from "@sequoia-leaf/core";

import type { NodeInfo } from "./nodes.ts";
import type { ResearchInfo } from "./research.ts";

/** All five line kinds set to one grade together. */
const lineGrades = (grade: number) => ({
  belt: grade,
  tunnel: grade,
  splitter: grade,
  joiner: grade,
  sorter: grade,
});

export const LINE_NODES: readonly NodeInfo[] = [
  {
    id: "rollers",
    tier: 1,
    kind: "project",
    title: "Oiled rollers for the lines",
    from: "The gnomes",
    say: "The plain wooden beds drag by noon. Oiled rollers with a gear apiece will keep them turning.",
    want: { plank: 100, gear: 40 },
    unlocks: { grades: lineGrades(2) },
  },
];

export const LINE_RESEARCH: readonly ResearchInfo[] = [
  {
    id: "gearedlines",
    tier: 3,
    name: "Geared lines",
    what: `Unlocks grade 4 belts, tunnels, splitters, joiners and sorters: ${perMinute(450, "items")}.`,
    cost: { timber: 450 },
    unlocks: { grades: lineGrades(4) },
  },
  {
    id: "woundlines",
    tier: 5,
    name: "Wound lines",
    what: `Unlocks grade 6 belts, tunnels, splitters, joiners and sorters: ${perMinute(900, "items")}.`,
    cost: { spark: 5000 },
    needs: ["sparkfolio"],
    unlocks: { grades: lineGrades(6) },
  },
  {
    id: "tarlines",
    tier: 6,
    name: "Varnished lines",
    what: `Unlocks grade 7 belts, tunnels, splitters, joiners and sorters: ${perMinute(1200, "items")}.`,
    cost: { spark: 12000 },
    needs: ["varnishing"],
    unlocks: { grades: lineGrades(7) },
  },
  {
    id: "launchlines",
    tier: 8,
    name: "Charged lines",
    what: `Unlocks grade 9 belts, tunnels, splitters, joiners and sorters: ${perMinute(2400, "items")}.`,
    cost: { star: 50000 },
    needs: ["charging"],
    unlocks: { grades: lineGrades(9) },
  },
];

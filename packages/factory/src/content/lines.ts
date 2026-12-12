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

/**
 * The goal that unlocks each line grade, from grade 2 up: each needs the one before it, so the grades
 * open in order and no grade comes with a higher one. A yard kept before they were chained is read
 * with the lower ones done (`ladder.ts`).
 */
export const LINE_LADDER: readonly string[] = [
  "rollers",
  "wax",
  "gearedlines",
  "brassfittings",
  "woundlines",
  "tarlines",
  "lines4",
  "launchlines",
];

/**
 * Counts as done every line grade's goal below the highest one done (`done`, by goal number,
 * `goalOf` naming them). A yard kept before the grades were chained (#336) may have a higher one done
 * without the new ones below it; play cannot leave one so now. What the yard has done stays as kept.
 */
export function ladderDone(done: Uint8Array, goalOf: (id: string) => number | null): void {
  const ladder = LINE_LADDER.map(goalOf);
  const top = ladder.findLastIndex((g) => g !== null && done[g] === 1);
  for (const g of ladder.slice(0, Math.max(0, top))) if (g !== null) done[g] = 1;
}

export const LINE_NODES: readonly NodeInfo[] = [
  {
    id: "rollers",
    tier: 1,
    kind: "project",
    title: "Planed boards for the lines",
    from: "The gnomes",
    say: "The plain wooden beds drag by noon. Planed boards with a gear apiece will keep them turning.",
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
    needs: ["wax"],
    unlocks: { grades: lineGrades(4) },
  },
  {
    id: "woundlines",
    tier: 5,
    name: "Wound lines",
    what: `Unlocks grade 6 belts, tunnels, splitters, joiners and sorters: ${perMinute(900, "items")}.`,
    cost: { spark: 5000 },
    needs: ["sparkfolio", "brassfittings"],
    unlocks: { grades: lineGrades(6) },
  },
  {
    id: "tarlines",
    tier: 6,
    name: "Varnished lines",
    what: `Unlocks grade 7 belts, tunnels, splitters, joiners and sorters: ${perMinute(1200, "items")}.`,
    cost: { spark: 12000 },
    needs: ["varnishing", "woundlines"],
    unlocks: { grades: lineGrades(7) },
  },
  {
    id: "launchlines",
    tier: 8,
    name: "Charged lines",
    what: `Unlocks grade 9 belts, tunnels, splitters, joiners and sorters: ${perMinute(2400, "items")}.`,
    cost: { star: 25000 },
    needs: ["charging", "lines4"],
    unlocks: { grades: lineGrades(9) },
  },
];

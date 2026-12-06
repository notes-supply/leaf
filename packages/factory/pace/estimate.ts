/**
 * The planner's estimate of a tier the pace player cannot lay out yet (`bun pace.ts --from 5`), as
 * tier 3's once was: from a staged top yard at the tier's opening (every goal below it done, the
 * guild's first nine plots, 100,000 Coins), its commission's path, each goal by the planner. A node
 * takes the minutes its lines are built for (`MINUTES_FROM`), and the pieces of grade III lines
 * enough for that, set down by hand; a piece of research takes its folios at what the Studies are
 * built for (`FOLIOS_FROM`) of each kind at once, one piece at a time, and the lines that make them
 * that fast are set down too. Nodes and research go on side by side. Waiting for Coins, and the clearing and the plots, are not counted: the line-hour test
 * (`thewire.test.ts`) is what holds the tables.
 */
import * as F from "../src/index.ts";
import { type SmogFigure, smogFigure } from "./smog.ts";

/**
 * What SPEC-2 section 8 means tiers 5 to 8 to take, in minutes from the opening to the commission
 * done, and the part of that spent building; and tiers 9 and 10, which SPEC-2 does not have, each at
 * 1.5 times the one before, as each is pitched (`content/tier9.ts`, `content/tier10.ts`). Tier 10 has
 * no commission: its time runs to its last node, the long road.
 */
export const TARGETS_FROM: Readonly<
  Record<number, { minutes: readonly [number, number]; building: readonly [number, number] }>
> = {
  5: { minutes: [2880, 4320], building: [300, 420] },
  6: { minutes: [2880, 4320], building: [360, 480] },
  7: { minutes: [4320, 5760], building: [480, 660] },
  8: { minutes: [5760, 7200], building: [600, 780] },
  9: { minutes: [8640, 10800], building: [900, 1170] },
  10: { minutes: [12960, 16200], building: [1350, 1755] },
};
/** The minutes of waiting a goal's lines are built for, tiers 5 to 10. */
export const MINUTES_FROM: Readonly<Record<number, number>> = { 5: 20, 6: 20, 7: 30, 8: 30, 9: 30, 10: 30 };
/** Folios a minute the Studies are built for, of each kind, in the Spark and Star eras. */
export const FOLIOS_FROM = 60;
/** Seconds of a person's time for a piece set down, as the pace player counts it (`HANDS.piece` at `CARE`). */
const PIECE_SECONDS = 16;

/** The research a goal needs, all the way down, each after what it needs, once. */
function path(g: F.Goal, out: F.Goal[] = []): F.Goal[] {
  for (const n of F.GOALS[g]?.needs ?? []) if (!out.includes(n)) path(n, out);
  if (!F.isNode(g) && !out.includes(g)) out.push(g);
  return out;
}

/** A goal's grade III line-hours: each thing it wants, as the planner counts it (`lineHours`: a rocket as its parts). */
const lineHours = (g: F.Goal): number =>
  F.ALL_ITEMS.reduce((sum, n) => sum + F.lineHours(n, F.GOALS[g]?.want[n] ?? 0), 0);

/** The pieces of the grade III lines that make what a goal wants in `minutes`. */
function pieces(g: F.Goal, minutes: number): number {
  const want = F.GOALS[g]?.want ?? F.counts();
  return F.ALL_ITEMS.reduce((sum, n) => {
    const count = want[n] ?? 0;
    if (count === 0 || F.isFolio(n)) return sum;
    return sum + F.bill(F.tree(n, count / minutes, 3)).reduce((s, b) => s + Math.ceil(b.count), 0);
  }, 0);
}

export interface Estimate {
  readonly tier: number;
  readonly rows: readonly {
    readonly goal: string;
    readonly hours: number;
    readonly folios: number;
    readonly minutes: number;
    readonly pieces: number;
  }[];
  readonly nodes: number;
  readonly research: number;
  readonly building: number;
  readonly minutes: number;
  /** The smog on the plot its dirty work stands on, with no second plot (`smog.ts`), for a tier with one named. */
  readonly smog: SmogFigure | null;
}

/**
 * The estimate for a tier: its nodes in the tables' order up to its commission (the long works after
 * it are no part of the path), beside the research those nodes need (a node before the commission
 * may need some the commission does not: tier 6's gate path, the powerhouse).
 */
export function estimate(tier: number): Estimate {
  const all = F.ALL_GOALS.filter((g) => F.isNode(g) && F.GOALS[g]?.tier === tier);
  const commission = all.find((g) => F.GOALS[g]?.kind === "commission");
  const nodes = commission === undefined ? all : all.slice(0, all.indexOf(commission) + 1);
  const research = [...new Set(nodes.flatMap((g) => path(g)))].filter((g) => F.GOALS[g]?.tier === tier);
  const per = MINUTES_FROM[tier] ?? 20;
  const rows = [...nodes, ...research].map((g) => {
    const want = F.GOALS[g]?.want ?? F.counts();
    const folios = Math.max(0, ...F.ALL_ITEMS.filter(F.isFolio).map((k) => want[k] ?? 0));
    const node = F.isNode(g);
    return {
      goal: F.GOALS[g]?.id ?? "",
      hours: lineHours(g),
      folios,
      minutes: node ? per : folios / FOLIOS_FROM,
      pieces: node ? pieces(g, per) : 0,
    };
  });
  const sum = (f: (r: (typeof rows)[number]) => number, node: boolean): number =>
    rows.filter((r) => F.isNode(F.goal(r.goal)) === node).reduce((s, r) => s + f(r), 0);
  // The lines that make the folios the path studies, of each kind, as fast as the Studies take them.
  const kinds = F.ALL_ITEMS.filter((k) => F.isFolio(k) && research.some((g) => (F.GOALS[g]?.want[k] ?? 0) > 0));
  const folioPieces = kinds.reduce(
    (s, k) => s + F.bill(F.tree(k, FOLIOS_FROM, 3)).reduce((t, b) => t + Math.ceil(b.count), 0),
    0,
  );
  const building = ((sum((r) => r.pieces, true) + folioPieces) * PIECE_SECONDS) / 60;
  const onNodes = sum((r) => r.minutes, true) + building;
  const onResearch = sum((r) => r.minutes, false);
  const smog = smogFigure(tier, nodes, per, kinds, FOLIOS_FROM, onResearch);
  return { tier, rows, nodes: onNodes, research: onResearch, building, minutes: Math.max(onNodes, onResearch), smog };
}

/** A number of the table, whole. */
const n = (v: number): string => String(Math.round(v));

/** The smog figure in a sentence, against SPEC-2's target where it has one. */
const smogText = (s: SmogFigure): string =>
  `Smog on ${s.plot}, with every dirty machine of the tier's lines on it and no second plot: the most ${n(s.most)} of ${F.SMOG.most}; its machines lose ${(s.lost * 100).toFixed(1)}% of their ticks; ${s.target ? `the target ${s.target[0]}% to ${s.target[1]}%` : "no target for this tier"}.`;

/** The estimate as a table, against SPEC-2's targets. */
export function estimateText(e: Estimate): string {
  const t = TARGETS_FROM[e.tier];
  return [
    `Tier ${e.tier}, the planner's estimate (the pace player cannot lay it out yet): ${MINUTES_FROM[e.tier] ?? 20} minutes a goal's lines are built for, ${FOLIOS_FROM} folios a minute of each kind.`,
    "",
    "| goal | grade III line-hours | folios | minutes | pieces set down |",
    "| --- | ---: | ---: | ---: | ---: |",
    ...e.rows.map((r) => `| ${r.goal} | ${r.hours.toFixed(2)} | ${n(r.folios)} | ${n(r.minutes)} | ${n(r.pieces)} |`),
    "",
    `Nodes and their building: ${n(e.nodes)} minutes (building ${n(e.building)}). Research on the commission's path: ${n(e.research)} minutes.`,
    `The tier, opening to commission: ${n(e.minutes)} minutes${t ? `; the target ${t.minutes[0]} to ${t.minutes[1]}, building ${t.building[0]} to ${t.building[1]}` : ""}.`,
    ...(e.smog ? [smogText(e.smog)] : []),
  ].join("\n");
}

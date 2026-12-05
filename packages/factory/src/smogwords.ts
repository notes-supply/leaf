/**
 * Smog as a player reads it (`smog.ts` has the rules): a plot's card, with its level, what its dirty
 * pieces make a minute as their own cards say it, what it clears, and how its machines work; what a
 * plot for sale and a redwood would clear; and the trouble a smoggy plot is in. A piece across more
 * than one plot counts on each for its tiles' share of what it makes (`shareOn`), as the rules deal it
 * (`smogsplit.ts`), so what a plot's card says is made is what its level is counted up by.
 */
import { perMinute, whole } from "@sequoia-leaf/core";

import { BURNS } from "./burns.ts";
import { SMOG } from "./content/smog.ts";
import { alight, fuelNow } from "./kinds/burner.ts";
import { makes, MINUTE, mixPerMinute } from "./planner.ts";
import { litAt } from "./power.ts";
import { pieceOf, piecesTiles } from "./sizes.ts";
import { shareAt, standingOn, stepOf } from "./smog.ts";
import { smogParts, smogTilesOn } from "./smogsplit.ts";
import { machineRate } from "./status.ts";
import { isKind, type Kind, MIX_OF, NONE, RECIPES_N, SMOG_OF } from "./tables.ts";
import { KIT } from "./wire.ts";
import type { Yard } from "./yard.ts";

/** What a plot's ground clears a minute, and each redwood standing on one. */
const GROUND = (SMOG.ground * MINUTE) / SMOG.every;
const REDWOOD = (SMOG.redwood * MINUTE) / SMOG.every;

/** What a plot clears a minute: its ground plus every standing redwood on it. */
export const smogClearsRate = (y: Yard, n: number): number => GROUND + REDWOOD * standingOn(y, n);

/** What a smoky kind makes a minute at a grade, flat out: 0 for burners (by fuel) and clean kinds. */
export function machineSmogRate(k: Kind, grade: number): number {
  const each = SMOG_OF[k] ?? 0;
  if (each === 0) return 0;
  if (MIX_OF[k]) return each * mixPerMinute(k, grade);
  const recipe = RECIPES_N.find((r) => r.by === k) ?? null;
  return recipe ? each * makes(k, grade, recipe) : 0;
}

/**
 * What the piece standing on its own tile `i` makes of smog a minute, as its own card says it: a
 * burner, what its fuel adds a piece for each piece it burns a minute, of the fuel it burns now
 * (`fuelNow`, as the yard's needs count it), while power reaches it; any other piece, what it adds for
 * each thing it finishes times its things a minute (`machineRate`: at its grade's pace, the share
 * power and smog let it, and no more than its way out carries).
 */
export function smogRate(y: Yard, i: number): number {
  const k = y.kind[i] ?? NONE;
  if (BURNS[k]) {
    if (!alight(KIT, y, i) || !litAt(y, i)) return 0;
    const fuel = fuelNow(KIT, y, i);
    return fuel && fuel.smog > 0 ? (fuel.smog * MINUTE) / fuel.ticks : 0;
  }
  const each = SMOG_OF[k] ?? 0;
  return each === 0 ? 0 : each * machineRate(y, i).effective;
}

/** Whether a piece whose kind makes smog, by a thing or by its fuel, stands with its own tile on `i`. */
export function dirtyAt(y: Yard, i: number): boolean {
  const k = y.kind[i] ?? NONE;
  return (SMOG_OF[k] !== 0 || Boolean(BURNS[k])) && isKind(k) && pieceOf(y, i) === i;
}

/**
 * The share of the smog the piece on its own tile `i` makes that goes to plot `n`: its tiles on the
 * plot of all of them on plots (`smogsplit.ts`). All of it for a piece wholly on the plot, none for one
 * not on it at all.
 */
export function shareOn(y: Yard, i: number, n: number): number {
  const parts = smogParts(y, i);
  return parts === 0 ? 0 : smogTilesOn(y, i, n) / parts;
}

/**
 * The plots the smog of the piece on its own tile `i` goes to, each by its place in the land's plots
 * with its share (`shareOn`), the plot of its own tile first: just that one for a piece wholly on it.
 */
export function smogSplit(y: Yard, i: number): readonly { readonly plot: number; readonly share: number }[] {
  const plots = new Set(piecesTiles(y, i).map((t) => y.land.plot[t] ?? NONE));
  return [...plots].filter((p) => p !== NONE).map((plot) => ({ plot, share: shareOn(y, i, plot) }));
}

/** What a plot's dirty pieces make a minute, each as its own card says it (`smogRate`), each across plots for its share. */
export function madeOn(y: Yard, n: number): number {
  let made = 0;
  for (let i = 0; i < y.kind.length; i++) {
    const share = dirtyAt(y, i) ? shareOn(y, i, n) : 0;
    if (share > 0) made += smogRate(y, i) * share;
  }
  return made;
}

/** What every plot's dirty pieces make a minute, into `out` by the plot's place (`madeOn` of each, in one pass over the yard). */
export function madeInto(y: Yard, out: Float32Array): void {
  out.fill(0);
  for (let i = 0; i < y.kind.length; i++) {
    const parts = dirtyAt(y, i) ? smogParts(y, i) : 0;
    if (parts === 0) continue;
    const each = smogRate(y, i) / parts;
    for (const t of piecesTiles(y, i)) {
      const p = y.land.plot[t] ?? NONE;
      if (p < out.length) out[p] = (out[p] ?? 0) + each;
    }
  }
}

/** What a plot clears a minute in words, and in all: "420 /min: the ground 300, 1 redwood 120". */
function cleared(y: Yard, n: number, of = ""): string {
  const trees = standingOn(y, n);
  const by = trees === 0 ? "" : `, ${trees} redwood${trees === 1 ? "" : "s"} ${whole(REDWOOD * trees)}`;
  return `${perMinute(GROUND + REDWOOD * trees, of)}: the ground ${whole(GROUND)}${by}`;
}

/** How the machines on a plot at a step work, in words, as a piece's own line says it (`slow`): "at full pace", "at 75% of their pace". */
const paceWords = (s: number): string =>
  s === 0 ? "at full pace" : `at ${Math.floor(shareAt(s) * 100)}% of their pace`;

/** A plot's smog, for its card, for a plot the yard owns: its level, what is made and cleared, and how its machines work. */
export function smogLine(y: Yard, n: number): string {
  const level = y.smog.level[n] ?? 0;
  return `Smog ${whole(level)} of ${whole(SMOG.most)}. Made ${perMinute(madeOn(y, n))}. Cleared ${cleared(y, n)}. Machines here work ${paceWords(stepOf(level))}.`;
}

/** What a plot for sale would clear, for its card: "Clears 420 smog /min: the ground 300, 1 redwood 120." */
export const clearsLine = (y: Yard, n: number): string => `Clears ${cleared(y, n, "smog")}.`;

/** What a redwood clears, for its card. */
export const redwoodClears = (): string => `Clears ${perMinute(REDWOOD, "smog")} from this plot.`;

/** A dirty kind standing on a plot (`smogSources`): how many stand on it, wholly or in part, how many of those stand across into another plot, and the smog they make on it a minute now. */
export interface SmogSource {
  readonly kind: Kind;
  readonly count: number;
  readonly across: number;
  readonly rate: number;
}

/** The dirty kinds standing on a plot, each piece across plots for its share (`shareOn`), the most smog first. */
export function smogSources(y: Yard, n: number): readonly SmogSource[] {
  const by = new Map<Kind, { count: number; across: number; rate: number }>();
  for (let i = 0; i < y.kind.length; i++) {
    const share = dirtyAt(y, i) ? shareOn(y, i, n) : 0;
    const k = y.kind[i] ?? NONE;
    if (share === 0 || !isKind(k)) continue;
    const rate = smogRate(y, i) * share;
    const across = share < 1 ? 1 : 0;
    const has = by.get(k);
    if (has) {
      has.count++;
      has.across += across;
      has.rate += rate;
    } else by.set(k, { count: 1, across, rate });
  }
  return [...by.entries()]
    .filter(([, v]) => v.rate > 0)
    .map(([kind, v]) => ({ kind, count: v.count, across: v.across, rate: v.rate }))
    .toSorted((a, b) => b.rate - a.rate || a.kind - b.kind);
}

/** The smog thresholds and the machine pace at each step, in one plain sentence. */
export function smogStepsLine(): string {
  const parts = SMOG.steps.map((at, k) => `${whole(at)} (${Math.floor(shareAt(k + 1) * 100)}%)`);
  return `Slows machines here at ${parts.slice(0, -1).join(", ")} and ${parts.at(-1) ?? ""}.`;
}

/** Plain, actionable counterplay for smog on a plot; mentions fuel once powerhouses are unlocked. */
export const smogAdvice = (cleanerFuel: boolean): string =>
  cleanerFuel
    ? "Smog stays on its own plot. Spread smoky machines across plots, leave redwoods standing, or burn cleaner fuel."
    : "Smog stays on its own plot. Move smoky machines to other plots or leave redwoods standing to clear it.";

/** What a machine across plots does with its smog, in one plain sentence (`smogsplit.ts`). */
export const SPLIT_LINE =
  "A machine across two plots splits its smog between them by how many of its tiles are on each.";

/** A short explanation of smog for a smoky machine's stat tip. */
export const smogHint = (): string =>
  `Adds smog to its plot. Ground clears ${perMinute(GROUND)} and each redwood clears ${perMinute(REDWOOD)}. Past ${whole(SMOG.steps[0])}, machines on the plot slow down. ${SPLIT_LINE}`;

/** One-line plot smog reading for a slowed machine card. */
export function smogBalance(y: Yard, n: number): string {
  const level = y.smog.level[n] ?? 0;
  return `Smog ${whole(level)} of ${whole(SMOG.most)} (making ${perMinute(madeOn(y, n))}, clearing ${perMinute(smogClearsRate(y, n))}).`;
}

/** The trouble a plot at step 1 or more is in, by name, or nothing: "Smog on The Old Workings: its machines work at 75% of their pace." */
export function smogTrouble(y: Yard, n: number): string | null {
  const s = stepOf(y.smog.level[n] ?? 0);
  const plot = y.land.plots[n];
  return s === 0 || !plot ? null : `Smog on ${plot.name}: its machines work ${paceWords(s)}.`;
}

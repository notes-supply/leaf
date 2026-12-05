/**
 * Smog (tiers 5 to 8): each plot has a level, 0 to the most it holds, and what was made on it since it
 * was last counted (`Yard.smog`, by the plot's place in the land's `plots`). A piece whose kind makes smog
 * (`KindInfo.smog`, or a fuel's) adds it as it finishes a thing or takes a piece of fuel, to the plot
 * it stands on; a piece across more than one plot splits it between them by how many of its tiles are
 * on each, in whole units dealt by the time in the window, so no piece keeps anything for it
 * (`smogsplit.ts`). Nothing else makes any, and none passes from one plot to the next. Every
 * `SMOG.every` ticks each plot is counted: up by what was made, down by what its ground clears and each
 * redwood standing on it, held between 0 and the most. At each step (`SMOG.steps`) the pieces that work
 * on it work at a share of their pace: at step 1 three fourths, at step 2 two, at step 3 one.
 *
 * A plot's smog goes by its area: what its ground clears, the most it holds and the levels of its
 * steps are `SMOG`'s numbers for its share of `SMOG.area` tiles (`groundClears`, `levelOn`), so a
 * plot twice the size, with twice the machines, fills and empties as fast as one of `SMOG.area`.
 * Every plot of the guild land has `SMOG.area` tiles, and `SMOG`'s numbers themselves. Redwoods clear
 * `SMOG.redwood` each, on a plot of any size. That is
 * SPEC-2's "3 ticks in 4", "2 in 4" and "1 in 4" on average, exactly (`Holders.quarter` carries what is
 * past a whole half-tick), by pace and not by ticks lost, so with the yard short of power, which works
 * on some ticks, the two multiply. A piece is slowed by the plot its own tile is on (`smogPace`, and the
 * tick's `working`), even one whose smog is split: it works at one pace, and that is the pace of the
 * plot its card names. A plot's pace changes only where its level is set (`setLevel`), and a tick with
 * no plot slowed reads none, and does just what it did before smog.
 */
import { SMOG } from "./content/smog.ts";
import type { Land } from "./land.ts";
import { dealt, wholly } from "./smogsplit.ts";
import { NONE } from "./tables.ts";
import type { Smog, Yard } from "./yard.ts";

/** Adds `n` smog to what plot `p` has made since it was counted, up to the most a count holds, unless `p` is no plot. */
function madeOn(y: Yard, p: number, n: number): void {
  if (p !== NONE) y.smog.made[p] = Math.min(0xffff, (y.smog.made[p] ?? 0) + n);
}

/**
 * Adds `n` smog as the piece on its own tile `i` finishes a thing or takes a piece of fuel: all of it to
 * the plot it stands on, as before, or for a piece across more than one, each unit to the plot it is
 * dealt to (`smogsplit.ts`), so that `n` is added in all whichever way it is split.
 */
export function smogged(y: Yard, i: number, n: number): void {
  if (n <= 0) return;
  const own = y.land.plot[i] ?? NONE;
  if (wholly(y, i, own)) madeOn(y, own, n);
  else for (let u = 0; u < n; u++) madeOn(y, dealt(y, i, n, u), 1);
}

/**
 * A level of smog as it stands on plot `p` of a land: `n`, a level for a plot of `SMOG.area` tiles
 * (the most, a step, or a page's own mark), for the plot's share of `SMOG.area`, rounded down, never
 * under 1. A plot of `SMOG.area` tiles has `n` itself.
 */
export const levelOn = (land: Land, p: number, n: number): number =>
  Math.max(1, Math.floor((n * (land.plots[p]?.tiles ?? SMOG.area)) / SMOG.area));

/** The most smog plot `p` of a land holds. */
export const mostOn = (land: Land, p: number): number => levelOn(land, p, SMOG.most);

const [STEP_1, STEP_2, STEP_3] = SMOG.steps;
/** The step plot `p` of a land is at with smog `level`: 0 below its first, up to 3 (`SMOG.steps`, `levelOn`). */
export function stepOf(land: Land, p: number, level: number): number {
  if (level >= levelOn(land, p, STEP_3)) return 3;
  if (level >= levelOn(land, p, STEP_2)) return 2;
  return level >= levelOn(land, p, STEP_1) ? 1 : 0;
}

/** A plot's pace in fourths with no smog slowing it. */
export const FULL = 4;

/** Smog on a land of `plots` plots as a new yard has it: none, every plot at its full pace. */
export const noSmog = (plots: number): Smog => ({
  level: new Uint32Array(plots),
  made: new Uint16Array(plots),
  pace: new Uint8Array(plots).fill(FULL),
  slowed: 0,
  standing: new Uint8Array(plots),
});

/**
 * Sets a plot's smog level: the one place a level is set, at a count, as a yard is read, or by a test.
 * Where the plot's step changes, so does its pace in fourths (4 at step 0, then 3, 2 and 1) and the
 * count of plots slowed, which the tick reads (`Yard.smog`). Makes nothing.
 */
export function setLevel(y: Yard, p: number, level: number): void {
  const s = y.smog;
  s.level[p] = level;
  const q = FULL - stepOf(y.land, p, level);
  const was = s.pace[p] ?? FULL;
  if (q === was) return;
  s.pace[p] = q;
  s.slowed += (q < FULL ? 1 : 0) - (was < FULL ? 1 : 0);
}

/** The share of its pace a piece on a plot at step `s` works at. */
export const shareAt = (s: number): number => [1, 0.75, 0.5, 0.25][s] ?? 0.25;

/** The share of its pace the piece on a tile works at, as the smog on the plot of that tile lets it: a piece's own tile, for one across plots too. */
export function smogPace(y: Yard, i: number): number {
  const p = y.land.plot[i] ?? NONE;
  return shareAt(stepOf(y.land, p, y.smog.level[p] ?? 0));
}

/**
 * What the ground of plot `p` (by its place in the land's list) clears at a count: as much as the
 * yard's research lets each `SMOG.area` tiles clear (`Open.ground`, worked out from the goals done,
 * so the count after a piece of research is known clears the more), for the tiles it has, rounded
 * down. A plot of `SMOG.area` tiles, as every plot of the guild land is, clears `Open.ground`.
 */
export const groundClears = (y: Pick<Yard, "open" | "land">, p: number): number =>
  Math.floor((y.open.ground * (y.land.plots[p]?.tiles ?? 0)) / SMOG.area);

/** What plot `p` clears at a count: its ground (`groundClears`) and each redwood standing on it (`standingOn`). */
export const clearsAt = (y: Pick<Yard, "open" | "land">, p: number, standing: number): number =>
  groundClears(y, p) + SMOG.redwood * standing;

/**
 * Counts the land's redwoods standing on each plot into `out`, by the plot's place in the land's list,
 * in one pass over them: from what the yard has felled as it is now, the one place both the count and
 * every card ask, so a redwood felled stops clearing at the next count. Makes nothing.
 */
export function standingInto(y: Yard, out: Uint8Array): void {
  const { trees, plot } = y.land;
  out.fill(0);
  for (let t = 0; t < trees.length; t++) {
    const p = y.felled[t] === 1 ? NONE : (plot[trees[t]?.[0] ?? 0] ?? NONE);
    if (p !== NONE) out[p] = (out[p] ?? 0) + 1;
  }
}

/** How many of the land's redwoods stand on a plot, by its place in the land's list (`standingInto`). */
export function standingOn(y: Yard, n: number): number {
  standingInto(y, y.smog.standing);
  return y.smog.standing[n] ?? 0;
}

/**
 * Counts smog on every plot: up by what was made, down by what it clears, held between 0 and the
 * most. A yard with no smog on any plot, and none made, has nothing to count. Makes nothing.
 */
export function countSmog(y: Yard): void {
  const { level, made, standing } = y.smog;
  let any = false;
  for (let p = 0; p < level.length && !any; p++) any = level[p] !== 0 || made[p] !== 0;
  if (!any) return;
  standingInto(y, standing);
  for (let p = 0; p < level.length; p++) {
    const now = (level[p] ?? 0) + (made[p] ?? 0) - clearsAt(y, p, standing[p] ?? 0);
    const most = mostOn(y.land, p);
    setLevel(y, p, now < 0 ? 0 : now > most ? most : now);
    made[p] = 0;
  }
}

/**
 * Smog on each plot that has any, by the plot's id on its land, for a kept yard (`codec.ts`): its level
 * and what was made since it was counted. Nothing for a yard with none.
 */
export function keptSmog(y: Yard): { smog?: Record<string, [number, number]> } {
  const kept = y.land.plots.flatMap((p, n): [string, [number, number]][] => {
    const [level, made] = [y.smog.level[n] ?? 0, y.smog.made[n] ?? 0];
    return level === 0 && made === 0 ? [] : [[p.id, [level, made]]];
  });
  return kept.length === 0 ? {} : { smog: Object.fromEntries(kept) };
}

/** A whole number from 0 to `most` as kept, or 0 for anything else. */
const upTo = (v: unknown, most: number): number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= most ? v : 0;

/**
 * Puts back the smog kept on each plot of the land, by its id: a level no more than the most it holds,
 * and what was made since it was counted.
 */
export function smogOnto(y: Yard, kept: unknown): void {
  if (typeof kept !== "object" || kept === null || Array.isArray(kept)) return;
  y.land.plots.forEach((p, n) => {
    const v: unknown = Reflect.get(kept, p.id);
    if (!Array.isArray(v)) return;
    setLevel(y, n, upTo(v[0], mostOn(y.land, n)));
    y.smog.made[n] = upTo(v[1], 0xffff);
  });
}

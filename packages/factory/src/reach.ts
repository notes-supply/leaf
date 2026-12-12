/**
 * What a yard reaches from its depot (12-12, the lead): stepping across and down over its own tiles a piece may stand on
 * (`ground`: owned, no stream, no redwood), whatever stands there now, and under anything by tunnel as the rules let a
 * run go (`digsUnder`, as far as the tunnels' span, where tunnels are open), as a belt's way is found (`route`). Of that:
 * the tiles it reaches to build on; of each thing in the ground, the tiles a gatherer can work, standing on it with a
 * reached tile ahead to put out on; the water it can draw from, each pool with a reached tile beside it; and the plots it
 * owns that it reaches. A laying must leave a yard reaching no less (`relay-gate.ts`).
 */
import { at, digsUnder, DX, DY } from "./build.ts";
import { toward } from "./land.ts";
import { isPlot, locked, NONE, type Plot, TUNNEL } from "./tables.ts";
import { ground } from "./tiles.ts";
import type { Yard } from "./yard.ts";

export interface Reach {
  /** 1 on each tile reached. */
  readonly at: Uint8Array;
  readonly tiles: number;
  /** Of each thing in the ground, by its number: tiles a gatherer can work. */
  readonly worked: ReadonlyMap<number, number>;
  /** Tiles of the water it owns in pools it can draw from (a reached tile beside the pool). */
  readonly water: number;
  /** Plots it owns with a tile reached. */
  readonly plots: number;
}

/** Whether tile `i` lies on a plot the yard owns. */
const owns = (y: Yard, i: number): boolean => {
  const p = y.land.plot[i] ?? NONE;
  return isPlot(p) && y.plots.includes(p);
};

/** Whether a piece may stand on tile `i`, whatever stands there now (`ground`). */
const standsOn = (y: Yard, i: number): boolean => i >= 0 && ground(y, i % y.land.w, Math.floor(i / y.land.w)) === null;

/** The tiles a yard reaches from its depot, stepping and by tunnel. */
function reachedOf(y: Yard): Uint8Array {
  const { land } = y;
  const out = new Uint8Array(land.w * land.h);
  const start = at(y, land.depot[0], land.depot[1]);
  if (!standsOn(y, start)) return out;
  const span = locked(y.open, { build: TUNNEL }) === null ? y.open.span : 0;
  out[start] = 1;
  const todo = [start];
  for (let k = 0; k < todo.length; k++) {
    const i = todo[k] ?? 0;
    const [x, z] = [i % land.w, Math.floor(i / land.w)];
    for (let d = 0; d < 4; d++) {
      const j = toward(land, i, d);
      if (j < 0 || !standsOn(y, j)) continue;
      if (out[j] === 0) {
        out[j] = 1;
        todo.push(j);
      }
      // A tunnel's near mouth on `j`, its far mouth `s + 1` tiles beyond, under all between but the depot.
      for (let s = 1; s <= span; s++) {
        const [ux, uz] = [x + (DX[d] ?? 0) * (s + 1), z + (DY[d] ?? 0) * (s + 1)];
        if (!digsUnder(y, ux, uz)) break;
        const e = at(y, x + (DX[d] ?? 0) * (s + 2), z + (DY[d] ?? 0) * (s + 2));
        if (standsOn(y, e) && out[e] === 0) {
          out[e] = 1;
          todo.push(e);
        }
      }
    }
  }
  return out;
}

/** Whether a gatherer on tile `i` can work it: it may stand there, on a thing in the ground, with a reached tile ahead. */
const workable = (y: Yard, reached: Uint8Array, i: number): boolean =>
  (y.land.deposit[i] ?? NONE) !== NONE &&
  standsOn(y, i) &&
  [0, 1, 2, 3].some((d) => {
    const j = toward(y.land, i, d);
    return j >= 0 && reached[j] === 1;
  });

/** What a yard reaches (`Reach`). */
export function reachOf(y: Yard): Reach {
  const { land } = y;
  const reached = reachedOf(y);
  const worked = new Map<number, number>();
  const plots = new Set<number>();
  let tiles = 0;
  for (let i = 0; i < reached.length; i++) {
    if (workable(y, reached, i)) worked.set(land.deposit[i] ?? NONE, (worked.get(land.deposit[i] ?? NONE) ?? 0) + 1);
    if (reached[i] !== 1) continue;
    tiles++;
    plots.add(land.plot[i] ?? NONE);
  }
  // Each pool of owned water, all its tiles, where a reached tile lies beside any of them.
  const seen = new Uint8Array(reached.length);
  let water = 0;
  for (let i = 0; i < reached.length; i++) {
    if (seen[i] === 1 || land.water[i] !== 1 || !owns(y, i)) continue;
    const pool = [i];
    seen[i] = 1;
    let drawn = false;
    for (let k = 0; k < pool.length; k++)
      for (let d = 0; d < 4; d++) {
        const j = toward(land, pool[k] ?? 0, d);
        if (j < 0) continue;
        if (reached[j] === 1) drawn = true;
        if (seen[j] === 0 && land.water[j] === 1 && owns(y, j)) {
          seen[j] = 1;
          pool.push(j);
        }
      }
    if (drawn) water += pool.length;
  }
  return { at: reached, tiles, worked, water, plots: plots.size };
}

/** Of plot `p` counted as bought: of each thing in the ground in it, the tiles a gatherer can work. */
export function workedIn(y: Yard, p: Plot): Map<number, number> {
  const owned = y.plots.includes(p);
  if (!owned) y.plots.push(p);
  try {
    const reached = reachedOf(y);
    const out = new Map<number, number>();
    for (let i = 0; i < reached.length; i++)
      if (y.land.plot[i] === p && workable(y, reached, i))
        out.set(y.land.deposit[i] ?? NONE, (out.get(y.land.deposit[i] ?? NONE) ?? 0) + 1);
    return out;
  } finally {
    if (!owned) y.plots.splice(y.plots.indexOf(p), 1);
  }
}

/**
 * The plots a yard does not own holding a thing in the ground a gatherer cannot work once the plot is bought, the plots
 * bought in the order the land's steps open them (12-12, the lead): a plot beside its land bought alone, any other with
 * the plots bought before it (`boughtBefore`); each tile of a thing in it workable from what the yard then reaches.
 */
export function unworkedPlots(y: Yard): Plot[] {
  const owned = [...y.plots];
  const out: Plot[] = [];
  const { land } = y;
  try {
    for (const p of land.plots) {
      if (owned.includes(p.plot)) continue;
      const tiles = Array.from(land.plot.keys()).filter((i) => land.plot[i] === p.plot);
      if (!tiles.some((i) => (land.deposit[i] ?? NONE) !== NONE)) continue;
      const byLand = (land.touch[p.plot] ?? []).some((q) => owned.includes(q));
      const before = byLand ? [] : boughtBefore(y, owned, p.plot);
      y.plots.splice(0, y.plots.length, ...owned, ...before, p.plot);
      const reached = reachedOf(y);
      if (tiles.some((i) => (land.deposit[i] ?? NONE) !== NONE && !workable(y, reached, i))) out.push(p.plot);
    }
  } finally {
    y.plots.splice(0, y.plots.length, ...owned);
  }
  return out;
}

/**
 * The plots bought before plot `p`, not beside the yard's land: every plot of the steps up to its own that can be bought
 * by then, a plot bought only touching the yard's land (`plotState`), in whatever order within a step.
 */
function boughtBefore(y: Yard, owned: readonly Plot[], p: Plot): Plot[] {
  const { land } = y;
  const step = land.plots[p]?.step ?? 0;
  const have = new Set([...owned, p]);
  const out: Plot[] = [];
  const todo = [...owned];
  for (let k = 0; k < todo.length; k++)
    for (const r of land.touch[todo[k] ?? p] ?? [])
      if (!have.has(r) && (land.plots[r]?.step ?? Infinity) <= step) {
        have.add(r);
        out.push(r);
        todo.push(r);
      }
  return out;
}
